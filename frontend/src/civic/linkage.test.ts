import { describe, expect, it } from "vitest";
import { reportPositions, reportsAgainstModel } from "./linkage";
import { BASELINE, evaluate } from "../scenarios/engine/risk";
import { loadTestDataset } from "../scenarios/engine/testUtils";
import type { CommunityReport } from "./types";

const ds = loadTestDataset();
const rep = (zone_id: string, over: Partial<CommunityReport> = {}): CommunityReport => ({ zone_id, lat: 0, lon: 0, kind: "water_on_road", depth_class: "knee", status: "submitted", data_status: "citizen_reported", created_at: "2026-12-21T10:00:00Z", is_synthetic: false, ...over });
// a result with a known set of flagged squares
const res = evaluate(ds, { ...BASELINE, name: "t", rainfallMm: 300, durationH: 4, blockageFrac: 0.6 });
const flagged = res.zones.filter((z) => z.band === "higher" || z.band === "highest").map((z) => z.id);
const calm = res.zones.filter((z) => z.band === "lower").map((z) => z.id);

describe("resident reports against the scenario", () => {
  it("has flagged and calm squares to test with", () => { expect(flagged.length).toBeGreaterThan(0); expect(calm.length).toBeGreaterThan(0); });
  it("counts verified and unchecked reports separately", () => {
    const r = reportsAgainstModel(res, [rep(calm[0]), rep(calm[1], { status: "verified", data_status: "verified" }), rep(calm[2], { is_synthetic: true })]);
    expect(r).toMatchObject({ total: 3, verified: 1, citizenOnly: 2, demo: 1 });
  });
  it("counts the reports that sit in flagged squares", () => {
    const r = reportsAgainstModel(res, [rep(flagged[0]), rep(flagged[0], { data_status: "verified", status: "verified" }), rep(calm[0])]);
    expect(r.inFlagged).toEqual({ verified: 1, citizenOnly: 1, total: 2 });
    expect(r.flaggedZonesWithReports).toBe(1); expect(r.zonesWithReports).toBe(2); expect(r.flaggedZones).toBe(flagged.length);
  });
  it("handles no reports", () => {
    expect(reportsAgainstModel(res, [])).toMatchObject({ total: 0, verified: 0, citizenOnly: 0, zonesWithReports: 0, flaggedZonesWithReports: 0 });
  });
  it("does not change the scenario result (they are separate things)", () => {
    const before = JSON.stringify(res.zones.map((z) => z.index));
    reportsAgainstModel(res, [rep(flagged[0])]);
    expect(JSON.stringify(res.zones.map((z) => z.index))).toBe(before);
  });
});

describe("where reports are drawn", () => {
  it("a lone report sits at the centre of its square", () => {
    const z = ds.zones.zones[40];
    expect(reportPositions(ds, [rep(z.id)])).toEqual([{ report: expect.anything(), x: z.cx, y: z.cy }]);
  });
  it("several reports in one square are spread apart and stay inside it", () => {
    const z = ds.zones.zones[40]; const half = ds.zones.size_m / 2;
    const p = reportPositions(ds, [rep(z.id), rep(z.id), rep(z.id), rep(z.id)]);
    expect(new Set(p.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`)).size).toBe(4);
    for (const q of p) { expect(Math.abs(q.x - z.cx)).toBeLessThan(half); expect(Math.abs(q.y - z.cy)).toBeLessThan(half); }
  });
  it("ignores a report whose square is unknown", () => { expect(reportPositions(ds, [rep("zone_999")])).toEqual([]); });
});
