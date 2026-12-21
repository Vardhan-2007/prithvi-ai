// Scenario identity and comparison rules (pure, so they can be tested without the store).
import type { Scenario, ScenarioResult, ScenarioSource } from "./types";

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const sortedOverrides = (o: Scenario["overrides"]) => Object.fromEntries(Object.entries(o ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Does this patch change something that makes the scenario a different experiment (rain, drains, pumps, ground, sea)? */
export function isMaterialChange(cur: Scenario, p: Partial<Scenario>): boolean {
  if ("rainfallMm" in p && p.rainfallMm !== cur.rainfallMm) return true;
  if ("durationH" in p && p.durationH !== cur.durationH) return true;
  if ("blockageFrac" in p && p.blockageFrac !== cur.blockageFrac) return true;
  if ("pumps" in p && !!p.pumps !== !!cur.pumps) return true;
  if ("soilWetness" in p && (p.soilWetness ?? 0) !== (cur.soilWetness ?? 0)) return true;
  if ("seaLevelM" in p && (p.seaLevelM ?? 0) !== (cur.seaLevelM ?? 0)) return true;
  if ("overrides" in p && !same(sortedOverrides(p.overrides ?? {}), sortedOverrides(cur.overrides))) return true;
  if ("storm" in p && !same(p.storm, cur.storm)) return true;
  // moving the rain or duration sliders drops an hour-by-hour storm even when the totals look the same
  if (!("storm" in p) && ("rainfallMm" in p || "durationH" in p) && cur.storm) return true;
  return false;
}

/** The source after a patch. A user's material change turns forecast, replay, shared and demo scenarios into "manual". */
export function sourceAfterPatch(cur: Scenario, p: Partial<Scenario>, opts?: { keepSource?: boolean }): ScenarioSource {
  if ("source" in p && p.source) return p.source;
  const was: ScenarioSource = cur.source ?? { kind: "manual" };
  if (opts?.keepSource || !isMaterialChange(cur, p)) return was;
  return was.kind === "manual" ? was : { kind: "manual", from: was };
}

/** True only while the scenario is still the replay of `date`. */
export const isReplayOf = (sc: Scenario, date: string) => sc.source?.kind === "replay" && sc.source.date === date;
/** True when the scenario was a replay of `date` and has since been changed by hand. */
export const wasReplayOf = (sc: Scenario, date: string) => sc.source?.kind === "manual" && sc.source.from?.kind === "replay" && sc.source.from.date === date;

/** A baseline may be compared with a result only at the same scoring stage (provisional vs provisional, final vs final). */
export function comparableBaseline<R extends Pick<ScenarioResult, "stage">>(res: Pick<ScenarioResult, "stage">, base: R | null): R | null {
  return base && base.stage === res.stage ? base : null;
}
