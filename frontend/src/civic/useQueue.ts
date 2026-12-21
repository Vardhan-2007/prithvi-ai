import { useEffect, useState } from "react";
import { civic } from "./api";
import { flushQueue, loadQueue, type FlushResult, type KV } from "./queue";

/** The browser's own storage, tolerating private mode or a full disk. */
export const deviceKV: KV = {
  getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable: nothing is kept */ } },
};

const listeners = new Set<() => void>();
export const queueChanged = () => listeners.forEach((f) => f());
let flushing: Promise<FlushResult> | null = null;

/** One flush at a time, so two screens cannot send the same waiting reports together. */
export function flushNow(): Promise<FlushResult> {
  if (!flushing) flushing = flushQueue(deviceKV, civic.submit).finally(() => { flushing = null; queueChanged(); });
  return flushing;
}

export function useQueue() {
  const [count, setCount] = useState(() => loadQueue(deviceKV).length);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<FlushResult | null>(null);
  useEffect(() => {
    const refresh = () => setCount(loadQueue(deviceKV).length);
    listeners.add(refresh);
    const run = () => { if (loadQueue(deviceKV).length) { setBusy(true); flushNow().then(setLast).finally(() => setBusy(false)); } };
    window.addEventListener("online", run);
    run();                                              // on opening: send what was left over from last time
    return () => { listeners.delete(refresh); window.removeEventListener("online", run); };
  }, []);
  const send = () => { setBusy(true); return flushNow().then((r) => { setLast(r); return r; }).finally(() => setBusy(false)); };
  return { count, busy, last, send };
}
