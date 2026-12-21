// Runs several flood simulations at the same time in background workers, apart from the screen's own run.
import BatchWorker from "./floodBatchWorker?worker";
import type { SolverInit } from "./floodSolver";
import type { BatchOut } from "./floodBatchWorker";

export interface BatchJob { id: string; init: SolverInit }
export interface BatchHandle { promise: Promise<Map<string, Uint16Array>>; cancel(): void }

/** At most 3 at once, and never all the processor cores: the screen must stay usable while the runs go. */
export const poolSize = () => Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));

export function runBatch(jobs: BatchJob[], onProgress: (id: string, fraction: number) => void): BatchHandle {
  const workers: Worker[] = [];
  let stop: () => void = () => undefined;
  const promise = new Promise<Map<string, Uint16Array>>((resolve, reject) => {
    const out = new Map<string, Uint16Array>();
    const queue = [...jobs];
    let settled = false;
    const fail = (e: Error) => { if (settled) return; settled = true; for (const w of workers) w.terminate(); workers.length = 0; reject(e); };
    stop = () => fail(new Error("cancelled"));
    const next = (w: Worker) => {
      const job = queue.shift();
      if (!job) {
        w.terminate(); workers.splice(workers.indexOf(w), 1);
        if (out.size === jobs.length && !settled) { settled = true; resolve(out); }
        return;
      }
      w.onmessage = (ev: MessageEvent<BatchOut>) => {
        const m = ev.data;
        if (m.type === "progress") onProgress(m.id, m.fraction);
        else if (m.type === "done") { out.set(m.id, m.peakMm); onProgress(m.id, 1); next(w); }
        else fail(new Error(m.message));
      };
      w.onerror = (e) => fail(new Error(e.message || "worker failed"));
      w.postMessage({ type: "run", id: job.id, init: job.init });
    };
    if (jobs.length === 0) { resolve(out); return; }
    for (let i = 0; i < Math.min(poolSize(), jobs.length); i++) { const w = new BatchWorker(); workers.push(w); next(w); }
  });
  return { promise, cancel: () => stop() };
}
