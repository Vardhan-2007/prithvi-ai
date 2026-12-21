// Live drain sensors (IoT prototype): turn the API's latest readings into inlet overrides for the scenario.
// Rules (same idea as backend/services/scenarios.py): a fresh "blocked" sensor blocks its inlet, but a user's own
// override always wins. Only overrides the sensors added are ever removed again.

export interface SensorRow {
  sensor_id: string; inlet_id: string; water_level_cm: number; ts: string | null; received_at: string;
  blocked: boolean; stale: boolean; lonlat: [number, number];
}

export interface SensorMergeState {
  applied: string[];     // inlet ids the sensors blocked (overrides we own)
  dismissed: string[];   // sensor-blocked inlets the user changed by hand: leave them alone until the sensor clears
}

export const EMPTY_SENSOR_STATE: SensorMergeState = { applied: [], dismissed: [] };

type Overrides = Record<string, "blocked" | "cleared">;

export function mergeSensorOverrides(overrides: Overrides, rows: SensorRow[], prev: SensorMergeState, knownInlets?: Set<string>):
  { overrides: Overrides; state: SensorMergeState; changed: boolean } {
  const blocked = new Set(rows.filter((r) => r.blocked && !r.stale && (!knownInlets || knownInlets.has(r.inlet_id))).map((r) => r.inlet_id));
  const out: Overrides = { ...overrides };
  const applied = new Set<string>(), dismissed = new Set(prev.dismissed.filter((id) => blocked.has(id)));
  for (const id of prev.applied) {
    if (out[id] !== "blocked") { if (blocked.has(id)) dismissed.add(id); continue; }   // the user changed it
    if (blocked.has(id)) applied.add(id); else delete out[id];                         // sensor cleared: undo ours
  }
  for (const id of blocked) {
    if (applied.has(id) || dismissed.has(id) || id in out) continue;                     // ours already, dismissed, or the user's
    out[id] = "blocked"; applied.add(id);
  }
  const keys = new Set([...Object.keys(overrides), ...Object.keys(out)]);
  const changed = [...keys].some((k) => overrides[k] !== out[k]);
  return { overrides: out, state: { applied: [...applied].sort(), dismissed: [...dismissed].sort() }, changed };
}
