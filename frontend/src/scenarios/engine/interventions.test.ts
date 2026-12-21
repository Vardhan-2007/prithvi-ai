import { describe, expect, it } from "vitest";
import { against, clearOrder, isDoNothing, outcome, packageCost, packageScenario, runKey, quickFlagged } from "./interventions";
import { BASELINE, evaluate } from "./risk";
import { DEFAULT_COSTS } from "./budget";
import { finalFromPeakMm, floodFacts, simInputs, solverInitFor, peakToMm } from "./rerun";
import { loadTestDataset } from "./testUtils";
import { FloodSolver } from "../../maps/twin3d/sim/floodSolver";
import { runToCompletion } from "../../maps/twin3d/sim/floodBatch";
import { scenarioStorm } from "../../maps/twin3d/sim/storm";
import type { Scenario } from "./types";

const ds = loadTestDataset();
// short but real: 60 mm in 2 h, then 3 h of drying; a quarter of the drains blocked
const SC: Scenario = { ...BASELINE, name: "test storm", rainfallMm: 60, durationH: 2, blockageFrac: 0.25, overrides: {}, pumps: false };
const order = clearOrder(ds, SC);

describe("which drains to clear first", () => {
  it("lists only drains that are blocked in the scenario, each once", () => {
    const blocked = new Set(ds.inlets.map((i, k) => ({ id: i.id, open: evaluate(ds, SC).inletOpen[k] })).filter((x) => !x.open).map((x) => x.id));
    expect(order.length).toBeGreaterThan(0);
    expect(new Set(order).size).toBe(order.length);
    for (const id of order) expect(blocked.has(id)).toBe(true);
  });
  it("lists every blocked drain, and does not depend on any finished run", () => {
    const open = evaluate(ds, SC).inletOpen;
    expect(order.length).toBe(open.filter((o) => !o).length);
    expect(clearOrder(ds, SC, DEFAULT_COSTS)).toEqual(order);
  });
  it("is empty when no drain is blocked", () => { expect(clearOrder(ds, { ...SC, blockageFrac: 0 })).toEqual([]); });
  it("does not change the scenario it is given", () => {
    const before = JSON.stringify(SC); clearOrder(ds, SC); expect(JSON.stringify(SC)).toBe(before);
  });
});

describe("applying a package", () => {
  it("clears the first N drains and leaves the input untouched", () => {
    const before = JSON.stringify(SC);
    const s = packageScenario(SC, order, { id: "p", drains: 3, pumps: false });
    expect(Object.keys(s.overrides!).sort()).toEqual(order.slice(0, 3).sort());
    expect(Object.values(s.overrides!).every((v) => v === "cleared")).toBe(true);
    expect(s.pumps).toBe(false); expect(JSON.stringify(SC)).toBe(before);
  });
  it("keeps the officer's own manual choices", () => {
    const s = packageScenario({ ...SC, overrides: { keep_me: "blocked" } }, order, { id: "p", drains: 1, pumps: true });
    expect(s.overrides!.keep_me).toBe("blocked"); expect(s.pumps).toBe(true);
  });
  it("costs drains and pumps with the placeholder prices, and never pays for pumps already out", () => {
    expect(packageCost(SC, order, { id: "a", drains: 4, pumps: false })).toBe(4 * DEFAULT_COSTS.clearInr);
    expect(packageCost(SC, order, { id: "b", drains: 0, pumps: true })).toBe(6 * DEFAULT_COSTS.pumpInr);
    expect(packageCost({ ...SC, pumps: true }, order, { id: "c", drains: 0, pumps: true })).toBe(0);
    expect(packageCost(SC, order, { id: "d", drains: 9999, pumps: false })).toBe(order.length * DEFAULT_COSTS.clearInr);   // cannot pay for more drains than are blocked
  });
  it("knows when a package does nothing", () => { expect(isDoNothing({ id: "x", drains: 0, pumps: false })).toBe(true); expect(isDoNothing({ id: "x", drains: 1, pumps: false })).toBe(false); });
});

describe("re-running a scenario", () => {
  it("gives the same answer as the screen's own run (same solver, same rounding, same scoring)", () => {
    // the screen's path: the worker posts a snapshot after each interval, rounded to mm; the last one is the final peak
    const init = solverInitFor(ds, SC);
    const solver = new FloodSolver(init);
    const total = Math.ceil(solver.totalSeconds / 120);
    for (let s = 1; s <= total; s++) solver.advanceSnapshot();
    const screenPeak = peakToMm(solver.peak);
    const batchPeak = runToCompletion(solverInitFor(ds, SC));
    expect(Array.from(batchPeak)).toEqual(Array.from(screenPeak));
    expect(finalFromPeakMm(ds, SC, batchPeak).zones.map((z) => z.index)).toEqual(finalFromPeakMm(ds, SC, screenPeak).zones.map((z) => z.index));
  }, 120000);
  it("uses the same inputs the screen starts with", () => {
    const i = simInputs(ds, { ...SC, pumps: true });
    expect(i.pumpCells.length).toBe(6); expect(i.inletOpen.length).toBe(ds.inlets.length); expect(i.conditions).toEqual({ soilWetness: 0, seaLevelM: 0 });
    expect(i.storm).toEqual(scenarioStorm(SC));
  });
});

describe("comparing packages by re-simulation", () => {
  const run = (sc: Scenario) => { const peak = runToCompletion(solverInitFor(ds, sc)); return { peak, res: finalFromPeakMm(ds, sc, peak), facts: floodFacts(ds, peak) }; };
  it("clearing drains and putting out pumps does not make the flooded area or flagged squares worse than doing nothing", () => {
    const base = run(SC);
    const all = packageScenario(SC, order, { id: "all", drains: order.length, pumps: true });
    const best = run(all);
    const b = outcome(ds, "none", 0, base.res, base.facts, null);
    const o = outcome(ds, "all", packageCost(SC, order, { id: "all", drains: order.length, pumps: true }), best.res, best.facts, quickFlagged(ds, all, base.res.zones.map((z) => z.factors.water)));
    const row = against(b, o);
    expect(row.worse).toBe(false);
    expect(best.facts.areaHa).toBeLessThanOrEqual(base.facts.areaHa + 1e-9);
    expect(o.metrics.openDrains).toBeGreaterThan(b.metrics.openDrains);
    expect(row.cost).toBeGreaterThan(0);
  }, 240000);
  it("reports a package that makes things worse as worse, and gives no 'per lakh' figure for it", () => {
    const sc = run(SC);
    const base = outcome(ds, "none", 0, sc.res, sc.facts, null);
    const worse = outcome(ds, "w", 15000, { ...sc.res, zones: sc.res.zones.map((z) => ({ ...z, band: "highest" as const })) }, { areaHa: sc.facts.areaHa + 1, maxDepthM: 1 }, null);
    const r = against(base, worse);
    expect(r.worse).toBe(true); expect(r.perLakh).toBeNull();
  }, 120000);
});

describe("when results go out of date", () => {
  const pk = [{ id: "a", drains: 2, pumps: false }];
  it("the key is the same for the same inputs and changes when any input changes", () => {
    const k = runKey(SC, pk, DEFAULT_COSTS);
    expect(runKey({ ...SC }, [...pk], { ...DEFAULT_COSTS })).toBe(k);
    expect(runKey({ ...SC, rainfallMm: 61 }, pk, DEFAULT_COSTS)).not.toBe(k);
    expect(runKey({ ...SC, overrides: { x: "blocked" } }, pk, DEFAULT_COSTS)).not.toBe(k);
    expect(runKey(SC, [{ id: "a", drains: 3, pumps: false }], DEFAULT_COSTS)).not.toBe(k);
    expect(runKey(SC, pk, { ...DEFAULT_COSTS, clearInr: 1 })).not.toBe(k);
    expect(runKey(SC, pk, DEFAULT_COSTS, ["a"])).not.toBe(runKey(SC, pk, DEFAULT_COSTS, ["b"]));
    expect(runKey({ ...SC, name: "renamed" }, pk, DEFAULT_COSTS)).toBe(k);   // a name does not change the answer
  });
});
