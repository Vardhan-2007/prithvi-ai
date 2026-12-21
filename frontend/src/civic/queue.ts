// Reports that could not be sent wait on the device and go out when the service answers again.
// Safe to retry: each report has a device-made id, and the service returns the same reference for the same id.
import { CivicApiError, NetworkError } from "./api";
import type { Receipt, ReportDraft } from "./types";

export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void }
export type Send = (d: ReportDraft) => Promise<Receipt>;

export const QUEUE_KEY = "prithvi.civic.queue.v1";
export const MINE_KEY = "prithvi.civic.mine.v1";
export const MAX_QUEUED = 20;
export const MAX_AGE_MS = 7 * 24 * 3600 * 1000;     // the service refuses older sightings anyway

export interface Mine { ref: string; created_at: string; kind: string }

function read<T>(kv: KV, key: string): T[] {
  try { const v = JSON.parse(kv.getItem(key) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
export const loadQueue = (kv: KV) => read<ReportDraft>(kv, QUEUE_KEY);
const saveQueue = (kv: KV, q: ReportDraft[]) => kv.setItem(QUEUE_KEY, JSON.stringify(q));
export const loadMine = (kv: KV) => read<Mine>(kv, MINE_KEY);
export function rememberMine(kv: KV, m: Mine) {
  const all = loadMine(kv).filter((x) => x.ref !== m.ref);
  kv.setItem(MINE_KEY, JSON.stringify([m, ...all].slice(0, 30)));
}

export function newClientId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = new Uint8Array(16); c?.getRandomValues?.(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("") || `r${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}

export type SendResult =
  | { kind: "sent"; receipt: Receipt }
  | { kind: "queued"; queued: number }
  | { kind: "queue_full" }
  | { kind: "refused"; code: string; message: string };

/** Try to send now. No answer -> keep it on the device. A "no" from the service -> tell the person, keep nothing. */
export async function sendOrQueue(kv: KV, d: ReportDraft, send: Send): Promise<SendResult> {
  try {
    const receipt = await send(d);
    rememberMine(kv, { ref: receipt.ref, created_at: receipt.created_at, kind: d.kind });
    return { kind: "sent", receipt };
  } catch (e) {
    if (e instanceof CivicApiError) return { kind: "refused", code: e.code, message: e.message };
    if (!(e instanceof NetworkError)) throw e;
    const q = loadQueue(kv);
    if (q.some((x) => x.client_id === d.client_id)) return { kind: "queued", queued: q.length };
    if (q.length >= MAX_QUEUED) return { kind: "queue_full" };
    saveQueue(kv, [...q, d]);
    return { kind: "queued", queued: q.length + 1 };
  }
}

export interface FlushResult { sent: Receipt[]; remaining: number; dropped: { client_id: string; message: string }[] }

/** Send what is waiting, oldest first. Stops at the first "no answer"; drops what the service refuses for good. */
export async function flushQueue(kv: KV, send: Send, now = Date.now()): Promise<FlushResult> {
  const q = loadQueue(kv);
  const keep: ReportDraft[] = []; const sent: Receipt[] = []; const dropped: FlushResult["dropped"] = [];
  let stopped = false;
  for (const d of q) {
    if (stopped) { keep.push(d); continue; }
    if (now - Date.parse(d.observed_at) > MAX_AGE_MS) { dropped.push({ client_id: d.client_id, message: "Older than 7 days." }); continue; }
    try {
      const receipt = await send(d);
      sent.push(receipt); rememberMine(kv, { ref: receipt.ref, created_at: receipt.created_at, kind: d.kind });
    } catch (e) {
      if (e instanceof CivicApiError && e.status !== 429) dropped.push({ client_id: d.client_id, message: e.message });
      else { keep.push(d); stopped = true; }          // no answer, or "too many": try again later, in order
    }
  }
  saveQueue(kv, keep);
  return { sent, remaining: keep.length, dropped };
}
