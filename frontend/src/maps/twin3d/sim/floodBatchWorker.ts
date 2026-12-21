/// <reference lib="webworker" />
import type { SolverInit } from "./floodSolver";
import { runToCompletion } from "./floodBatch";

export type BatchIn = { type: "run"; id: string; init: SolverInit };
export type BatchOut = { type: "progress"; id: string; fraction: number } | { type: "done"; id: string; peakMm: Uint16Array } | { type: "error"; id: string; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
ctx.onmessage = (ev: MessageEvent<BatchIn>) => {
  const m = ev.data;
  if (m.type !== "run") return;
  try {
    const peakMm = runToCompletion(m.init, (fraction) => ctx.postMessage({ type: "progress", id: m.id, fraction } satisfies BatchOut));
    ctx.postMessage({ type: "done", id: m.id, peakMm } satisfies BatchOut, [peakMm.buffer]);
  } catch (e) {
    ctx.postMessage({ type: "error", id: m.id, message: e instanceof Error ? e.message : String(e) } satisfies BatchOut);
  }
};
