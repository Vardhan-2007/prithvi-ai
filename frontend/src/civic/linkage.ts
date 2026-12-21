// Resident reports next to the simulated scenario. The two stay separate: reports never change the simulation, and the
// comparison here is a count, not a test of the model.
import { isFlagged } from "../scenarios/engine/risk";
import type { Dataset, ScenarioResult } from "../scenarios/engine/types";
import type { CommunityReport } from "./types";

export interface ReportsVsModel {
  total: number; verified: number; citizenOnly: number; demo: number;
  inFlagged: { verified: number; citizenOnly: number; total: number };
  zonesWithReports: number; flaggedZones: number; flaggedZonesWithReports: number;
}

export function reportsAgainstModel(res: ScenarioResult, reports: CommunityReport[]): ReportsVsModel {
  const flagged = new Set(res.zones.filter(isFlagged).map((z) => z.id));
  const withReports = new Set(reports.map((r) => r.zone_id));
  const out: ReportsVsModel = {
    total: reports.length, verified: 0, citizenOnly: 0, demo: 0, inFlagged: { verified: 0, citizenOnly: 0, total: 0 },
    zonesWithReports: withReports.size, flaggedZones: flagged.size, flaggedZonesWithReports: [...withReports].filter((z) => flagged.has(z)).length,
  };
  for (const r of reports) {
    const v = r.data_status === "verified";
    if (v) out.verified++; else out.citizenOnly++;
    if (r.is_synthetic) out.demo++;
    if (flagged.has(r.zone_id)) { out.inFlagged.total++; if (v) out.inFlagged.verified++; else out.inFlagged.citizenOnly++; }
  }
  return out;
}

/** Where to draw each report: the centre of its 100 m square; reports sharing a square are spread on a small ring so none hides another. */
export function reportPositions(ds: Pick<Dataset, "zones">, reports: CommunityReport[]): { report: CommunityReport; x: number; y: number }[] {
  const zones = new Map(ds.zones.zones.map((z) => [z.id, z]));
  const byZone = new Map<string, CommunityReport[]>();
  for (const r of reports) { if (zones.has(r.zone_id)) byZone.set(r.zone_id, [...(byZone.get(r.zone_id) ?? []), r]); }
  const out: { report: CommunityReport; x: number; y: number }[] = [];
  for (const [id, list] of byZone) {
    const z = zones.get(id)!;
    list.forEach((report, k) => {
      if (list.length === 1) { out.push({ report, x: z.cx, y: z.cy }); return; }
      const a = (2 * Math.PI * k) / list.length, rad = Math.min(30, 12 + 3 * list.length);   // stays inside the 100 m square
      out.push({ report, x: z.cx + rad * Math.cos(a), y: z.cy + rad * Math.sin(a) });
    });
  }
  return out;
}
