// Scenario A versus Scenario B: two completed (final) results and exactly what differs between them.
// Pure functions so the rules can be tested without the screen.
import type { Band, Dataset, Scenario, ScenarioResult } from "./types";
import { exposureSummary, isFlagged } from "./risk";

export interface RunMetrics {
  meanIndex: number;
  flagged: number;                       // zones in the Higher or Highest band
  bands: Record<Band, number>;
  openDrains: number; totalDrains: number;
  roadKm: number;                        // road length inside flagged zones
  facilities: number;                    // facilities inside flagged zones
}

export type ChangeGroup = "conditions" | "intervention";
export type ParamKey = "rain" | "duration" | "storm" | "soil" | "sea" | "blockage" | "overrides" | "pumps";
export interface ParamChange { key: ParamKey; group: ChangeGroup; a: string; b: string }

/** identical = nothing changed; interventions = only drains or pumps changed; conditions = rain, ground or sea changed too */
export type Attribution = "identical" | "interventions" | "conditions";
export type CompareOutcome =
  | { ok: true; changes: ParamChange[]; attribution: Attribution; a: RunMetrics; b: RunMetrics }
  | { ok: false; reason: "not-final" };

export function runMetrics(ds: Dataset, res: ScenarioResult): RunMetrics {
  const ex = exposureSummary(ds, res);
  return {
    meanIndex: res.meanIndex, flagged: res.zones.filter(isFlagged).length, bands: res.bandCounts,
    openDrains: res.inletOpen.filter(Boolean).length, totalDrains: res.inletOpen.length,
    roadKm: ex.roadKm, facilities: ex.facilities.length,
  };
}

const shape = (s: Scenario) => (s.storm ? `steps:${s.storm.mm.length * s.storm.stepH}` : "triangle");
const stormKey = (s: Scenario) => JSON.stringify(s.storm ? [s.storm.stepH, s.storm.mm] : null);
const overrideKey = (s: Scenario) => JSON.stringify(Object.entries(s.overrides ?? {}).sort(([x], [y]) => (x < y ? -1 : 1)));
const pct = (v: number | undefined) => `${Math.round((v ?? 0) * 100)} %`;

/** Every input that differs, labelled as a condition (the weather) or an intervention (what officers do). */
export function changedParameters(a: Scenario, b: Scenario): ParamChange[] {
  const out: ParamChange[] = [];
  const add = (key: ParamKey, group: ChangeGroup, av: string, bv: string) => out.push({ key, group, a: av, b: bv });
  if (a.rainfallMm !== b.rainfallMm) add("rain", "conditions", `${a.rainfallMm} mm`, `${b.rainfallMm} mm`);
  if (a.durationH !== b.durationH) add("duration", "conditions", `${a.durationH} h`, `${b.durationH} h`);
  if (stormKey(a) !== stormKey(b)) add("storm", "conditions", shape(a), shape(b));
  if ((a.soilWetness ?? 0) !== (b.soilWetness ?? 0)) add("soil", "conditions", pct(a.soilWetness), pct(b.soilWetness));
  if ((a.seaLevelM ?? 0) !== (b.seaLevelM ?? 0)) add("sea", "conditions", `${a.seaLevelM ?? 0} m`, `${b.seaLevelM ?? 0} m`);
  if (a.blockageFrac !== b.blockageFrac) add("blockage", "intervention", pct(a.blockageFrac), pct(b.blockageFrac));
  if (overrideKey(a) !== overrideKey(b)) add("overrides", "intervention", String(Object.keys(a.overrides ?? {}).length), String(Object.keys(b.overrides ?? {}).length));
  if (!!a.pumps !== !!b.pumps) add("pumps", "intervention", a.pumps ? "on" : "off", b.pumps ? "on" : "off");
  return out;
}

/** Compare two results. Both must be FINAL: a provisional score has no simulated water and is not comparable with a final one. */
export function compareRuns(ds: Dataset, a: ScenarioResult, b: ScenarioResult): CompareOutcome {
  if (a.stage !== "final" || b.stage !== "final") return { ok: false, reason: "not-final" };
  const changes = changedParameters(a.scenario, b.scenario);
  const attribution: Attribution = changes.length === 0 ? "identical" : changes.some((c) => c.group === "conditions") ? "conditions" : "interventions";
  return { ok: true, changes, attribution, a: runMetrics(ds, a), b: runMetrics(ds, b) };
}
