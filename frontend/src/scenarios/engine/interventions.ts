// Intervention packages: what an officer could do (clear some blocked drains, put out the temporary pumps), each re-run
// through the flood solver and compared with doing nothing. Drains and pumps are the only things a package changes, so
// rain, ground and sea are identical in every column and the differences can be credited to the package, in the model.
//
// Everything here is the model's answer on assumed drains with placeholder costs. It ranks options; it does not predict.
import { harmOf, moneyCurve, DEFAULT_COSTS, type Costs } from "./budget";
import { runMetrics, type RunMetrics } from "./compare";
import { evaluate, isFlagged, PUMP_COUNT } from "./risk";
import type { FloodFacts } from "./rerun";
import type { Dataset, Scenario, ScenarioResult } from "./types";

export interface Package { id: string; drains: number; pumps: boolean }
export const MAX_PACKAGES = 3;

/**
 * Blocked drains in the order they are worth clearing: the budget plan's order, then any other blocked drain.
 * It is worked out from the scenario alone (the quick score, never a finished run), so it does not change while the
 * screen's own run is going or after it finishes. A package therefore always means the same drains.
 */
export function clearOrder(ds: Dataset, sc: Scenario, costs: Costs = DEFAULT_COSTS): string[] {
  const steps = moneyCurve(ds, { ...sc, pumps: true, overrides: { ...sc.overrides } }, costs, 60);
  const ranked = steps.flatMap((p) => (p.action?.kind === "clear" ? [p.action.inletId] : []));
  const open = evaluate(ds, sc).inletOpen;
  const rest = ds.inlets.filter((inl, k) => !open[k] && !ranked.includes(inl.id)).map((inl) => inl.id);
  return [...ranked, ...rest];
}

/** The scenario with this package applied. The input is never changed. */
export function packageScenario(sc: Scenario, order: string[], p: Package): Scenario {
  const overrides = { ...sc.overrides };
  for (const id of order.slice(0, Math.max(0, p.drains))) overrides[id] = "cleared";
  return { ...sc, overrides, pumps: sc.pumps || p.pumps };
}

/** Placeholder cost of a package. Pumps already out in the scenario cost nothing extra; only drains actually cleared are paid for. */
export function packageCost(sc: Scenario, order: string[], p: Package, costs: Costs = DEFAULT_COSTS): number {
  const drains = Math.min(Math.max(0, p.drains), order.length);
  return drains * costs.clearInr + (p.pumps && !sc.pumps ? costs.pumpInr * PUMP_COUNT : 0);
}

export const isDoNothing = (p: Package) => p.drains <= 0 && !p.pumps;

export interface Outcome {
  id: string; cost: number; result: ScenarioResult; metrics: RunMetrics; facts: FloodFacts;
  harm: number;                 // the budget tool's exposure-weighted measure, on the FINAL score
  quickFlagged: number | null;  // what the quick estimate (water held fixed) said before the re-run; null for "do nothing"
}

export function outcome(ds: Dataset, id: string, cost: number, result: ScenarioResult, facts: FloodFacts, quickFlagged: number | null): Outcome {
  return { id, cost, result, metrics: runMetrics(ds, result), facts, harm: harmOf(ds, result), quickFlagged };
}

/** The quick estimate for a package: the scenario scored with the do-nothing run's water held fixed. */
export function quickFlagged(ds: Dataset, scenario: Scenario, baseWater: number[]): number {
  return evaluate(ds, scenario, { water: baseWater }).zones.filter(isFlagged).length;
}

export interface Row { id: string; cost: number; flaggedRemoved: number; areaRemovedHa: number; perLakh: number | null; worse: boolean }
/** Each package against doing nothing. `perLakh` = flagged zones removed per ₹1 lakh spent (null when nothing was spent or nothing removed). */
export function against(base: Outcome, o: Outcome): Row {
  const flaggedRemoved = base.metrics.flagged - o.metrics.flagged;
  const areaRemovedHa = base.facts.areaHa - o.facts.areaHa;
  return {
    id: o.id, cost: o.cost, flaggedRemoved, areaRemovedHa,
    perLakh: o.cost > 0 && flaggedRemoved > 0 ? flaggedRemoved / (o.cost / 1e5) : null,
    worse: flaggedRemoved < 0 || areaRemovedHa < -1e-9,
  };
}

/** A key that changes whenever anything a package depends on changes; results with an old key are out of date. */
export function runKey(sc: Scenario, packages: Package[], costs: Costs, order: string[] = []): string {
  return JSON.stringify([sc.rainfallMm, sc.durationH, sc.storm ?? null, sc.blockageFrac, Object.entries(sc.overrides ?? {}).sort(), !!sc.pumps, sc.soilWetness ?? 0, sc.seaLevelM ?? 0,
    packages.map((p) => [p.id, p.drains, p.pumps]), costs.clearInr, costs.pumpInr, order]);
}
