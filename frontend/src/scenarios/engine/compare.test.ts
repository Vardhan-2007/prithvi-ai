import { describe, expect, it } from "vitest";
import { changedParameters, compareRuns } from "./compare";
import { BASELINE, evaluate } from "./risk";
import { loadTestDataset } from "./testUtils";
import { stepStorm } from "../../maps/twin3d/sim/storm";
import type { Scenario } from "./types";

const ds = loadTestDataset();
const A: Scenario = { ...BASELINE, name: "A", rainfallMm: 120, durationH: 6, blockageFrac: 0.4, overrides: {}, pumps: false };
// a stand-in for the flood run: a smooth water factor, so final results exist without the worker
const water = (k: number) => ds.zones.zones.map((_, i) => Math.min(1, ((i % 17) / 17) * k));
const final = (s: Scenario, k = 1) => evaluate(ds, s, { water: water(k) });

describe("which inputs changed", () => {
  it("lists nothing for identical scenarios", () => { expect(changedParameters(A, { ...A })).toEqual([]); });
  it("labels drains and pumps as interventions and weather as conditions", () => {
    const ch = changedParameters(A, { ...A, blockageFrac: 0, pumps: true, rainfallMm: 150, seaLevelM: 1 });
    expect(Object.fromEntries(ch.map((c) => [c.key, c.group]))).toEqual({ rain: "conditions", sea: "conditions", blockage: "intervention", pumps: "intervention" });
    expect(ch.find((c) => c.key === "blockage")).toMatchObject({ a: "40 %", b: "0 %" });
  });
  it("sees a different rain shape even when the total is the same", () => {
    const steps = stepStorm([20, 60, 40], 1);
    const ch = changedParameters({ ...A, rainfallMm: 120, durationH: 3 }, { ...A, rainfallMm: 120, durationH: 3, storm: steps });
    expect(ch.map((c) => c.key)).toEqual(["storm"]);
  });
  it("counts manual drain changes", () => {
    expect(changedParameters(A, { ...A, overrides: { inlet_001: "cleared" } })).toEqual([{ key: "overrides", group: "intervention", a: "0", b: "1" }]);
  });
});

describe("comparing two final results", () => {
  it("refuses to compare a provisional result with a final one", () => {
    expect(compareRuns(ds, evaluate(ds, A), final(A))).toEqual({ ok: false, reason: "not-final" });
    expect(compareRuns(ds, final(A), evaluate(ds, A))).toEqual({ ok: false, reason: "not-final" });
  });
  it("credits the change to the interventions only when nothing else changed", () => {
    const B = { ...A, blockageFrac: 0, overrides: {}, pumps: true };
    const r = compareRuns(ds, final(A, 1), final(B, 0.5));
    expect(r.ok && r.attribution).toBe("interventions");
    if (r.ok) {
      expect(r.changes.map((c) => c.key).sort()).toEqual(["blockage", "pumps"]);
      expect(r.b.openDrains).toBeGreaterThan(r.a.openDrains);
      expect(r.a.totalDrains).toBe(r.b.totalDrains);
    }
  });
  it("refuses to credit interventions when the rain also changed", () => {
    const r = compareRuns(ds, final(A), final({ ...A, rainfallMm: 60, blockageFrac: 0 }));
    expect(r.ok && r.attribution).toBe("conditions");
  });
  it("reports identical runs as identical", () => {
    const r = compareRuns(ds, final(A), final({ ...A }));
    expect(r.ok && r.attribution).toBe("identical");
  });
  it("measures flagged zones and exposure from the final scores", () => {
    const r = compareRuns(ds, final(A, 1), final(A, 0));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.a.flagged).toBeGreaterThanOrEqual(r.b.flagged); expect(r.a.meanIndex).toBeGreaterThan(r.b.meanIndex); }
  });
});
