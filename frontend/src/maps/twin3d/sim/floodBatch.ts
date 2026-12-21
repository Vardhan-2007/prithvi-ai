// Run one flood simulation to the end with no snapshots kept: only the peak depths are needed.
import { FloodSolver, SNAP_S, type SolverInit } from "./floodSolver";
import { peakToMm } from "../../../scenarios/engine/rerun";

export function runToCompletion(init: SolverInit, onProgress?: (fraction: number) => void): Uint16Array {
  const solver = new FloodSolver(init);
  const total = Math.ceil(solver.totalSeconds / SNAP_S);
  for (let s = 1; s <= total; s++) {
    solver.advanceSnapshot();
    if (onProgress && (s % 10 === 0 || s === total)) onProgress(s / total);
  }
  return peakToMm(solver.peak);
}
