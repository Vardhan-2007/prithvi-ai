// Everything needed to run a scenario through the flood solver and score it, without the screen's own run.
// The screen's run (store.restart) and the comparison runs below use the SAME inputs and the SAME scoring, so a package
// compared with "do nothing" is judged by exactly what the app would show if the officer had applied it.
import { evaluate, zoneWater } from "./risk";
import type { Dataset, Scenario, ScenarioResult } from "./types";
import { buildSolverInit, FLOOD_DEPTH_M, type Conditions, type SolverInit } from "../../maps/twin3d/sim/floodSolver";
import { scenarioStorm } from "../../maps/twin3d/sim/storm";

export const TAIL_H = 3;        // hours of drying after the rain, as on the screen

export interface SimInputs { result: ReturnType<typeof evaluate>; inletOpen: boolean[]; pumpCells: number[]; storm: ReturnType<typeof scenarioStorm>; conditions: Conditions }

/** What the solver needs for a scenario, plus its provisional score. */
export function simInputs(ds: Dataset, scenario: Scenario): SimInputs {
  const result = evaluate(ds, scenario);
  const nx = ds.grid.nx, ny = ds.grid.ny, cell = ds.grid.cell_m;
  const pumpCells = result.pumpSites.map((p) => Math.min(ny - 1, Math.floor(p.y / cell)) * nx + Math.min(nx - 1, Math.floor(p.x / cell)));
  return { result, inletOpen: result.inletOpen, pumpCells, storm: scenarioStorm(scenario), conditions: { soilWetness: scenario.soilWetness ?? 0, seaLevelM: scenario.seaLevelM ?? 0 } };
}

export function solverInitFor(ds: Dataset, scenario: Scenario): SolverInit {
  const s = simInputs(ds, scenario);
  return buildSolverInit(ds, s.inletOpen, s.pumpCells, s.storm, 0, TAIL_H, s.conditions);
}

/** Peak depth in millimetres, rounded the way the screen's run stores it (so both paths give the same numbers). */
export const peakToMm = (peak: Float32Array): Uint16Array => {
  const o = new Uint16Array(peak.length);
  for (let i = 0; i < peak.length; i++) o[i] = Math.min(65535, Math.round(peak[i] * 1000));
  return o;
};

/** The FINAL score of a scenario from the peak depths of its finished flood run (millimetres). */
export function finalFromPeakMm(ds: Dataset, scenario: Scenario, peakMm: Uint16Array): ScenarioResult {
  const peak = new Float32Array(peakMm.length);
  for (let i = 0; i < peak.length; i++) peak[i] = peakMm[i] / 1000;
  return evaluate(ds, scenario, { water: zoneWater(ds, peak) });
}

export interface FloodFacts { areaHa: number; maxDepthM: number }
/** Area at or above the flood threshold (15 cm) and the deepest point, from the peak depths. */
export function floodFacts(ds: Dataset, peakMm: Uint16Array): FloodFacts {
  let cells = 0, max = 0;
  for (let i = 0; i < peakMm.length; i++) { const d = peakMm[i] / 1000; if (d >= FLOOD_DEPTH_M) cells++; if (d > max) max = d; }
  return { areaHa: (cells * ds.grid.cell_m * ds.grid.cell_m) / 10000, maxDepthM: max };
}
