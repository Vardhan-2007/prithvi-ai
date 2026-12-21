import { describe, expect, it } from "vitest";
import { CivicApiError, NetworkError } from "./api";
import { MAX_QUEUED, flushQueue, loadMine, loadQueue, sendOrQueue, type KV, type Send } from "./queue";
import type { Receipt, ReportDraft } from "./types";

const kv = (): KV & { data: Map<string, string> } => { const data = new Map<string, string>(); return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }; };
const draft = (n: number, ago = 0): ReportDraft => ({ client_id: `device-${String(n).padStart(8, "0")}x`, lat: 16.95, lon: 82.24, kind: "water_on_road", depth_class: "knee", description: "", lang: "en", observed_at: new Date(Date.now() - ago).toISOString() });
const receipt = (d: ReportDraft): Receipt => ({ ref: `KKD-${d.client_id.slice(-6).toUpperCase()}`, status: "submitted", created_at: new Date().toISOString(), zone_id: "zone_001", data_status: "citizen_reported" });
const ok: Send = async (d) => receipt(d);
const offline: Send = async () => { throw new NetworkError("offline"); };
const refuse = (status: number, code = "refused"): Send => async () => { throw new CivicApiError(status, code, "no"); };

describe("sending one report", () => {
  it("sends and remembers the reference on this device", async () => {
    const s = kv(); const d = draft(1);
    const r = await sendOrQueue(s, d, ok);
    expect(r.kind).toBe("sent");
    expect(loadMine(s)[0].ref).toBe(receipt(d).ref);
    expect(loadQueue(s)).toEqual([]);
  });
  it("keeps the report on the device when there is no answer", async () => {
    const s = kv(); const d = draft(1);
    expect(await sendOrQueue(s, d, offline)).toEqual({ kind: "queued", queued: 1 });
    expect(loadQueue(s)).toEqual([d]);
    expect(loadMine(s)).toEqual([]);                      // no reference exists yet
  });
  it("does not queue the same report twice when Send is pressed again", async () => {
    const s = kv(); const d = draft(1);
    await sendOrQueue(s, d, offline); await sendOrQueue(s, d, offline);
    expect(loadQueue(s)).toHaveLength(1);
  });
  it("does NOT queue a report the service refused", async () => {
    const s = kv();
    const r = await sendOrQueue(s, draft(1), refuse(422, "outside_area"));
    expect(r).toMatchObject({ kind: "refused", code: "outside_area" });
    expect(loadQueue(s)).toEqual([]);
  });
  it("stops taking reports when the queue is full", async () => {
    const s = kv();
    for (let i = 0; i < MAX_QUEUED; i++) await sendOrQueue(s, draft(i), offline);
    expect(await sendOrQueue(s, draft(999), offline)).toEqual({ kind: "queue_full" });
    expect(loadQueue(s)).toHaveLength(MAX_QUEUED);
  });
  it("lets a programming error through instead of hiding it", async () => {
    await expect(sendOrQueue(kv(), draft(1), async () => { throw new TypeError("bug"); })).rejects.toThrow("bug");
  });
});

describe("sending what is waiting", () => {
  it("sends everything oldest first and empties the queue", async () => {
    const s = kv(); const order: string[] = [];
    for (let i = 1; i <= 3; i++) await sendOrQueue(s, draft(i), offline);
    const r = await flushQueue(s, async (d) => { order.push(d.client_id); return receipt(d); });
    expect(order).toEqual([1, 2, 3].map((i) => draft(i).client_id));
    expect(r.sent).toHaveLength(3); expect(r.remaining).toBe(0); expect(loadQueue(s)).toEqual([]);
    expect(loadMine(s)).toHaveLength(3);
  });
  it("stops at the first missing answer and keeps the rest in order", async () => {
    const s = kv();
    for (let i = 1; i <= 4; i++) await sendOrQueue(s, draft(i), offline);
    let n = 0;
    const r = await flushQueue(s, async (d) => { if (++n === 3) throw new NetworkError("gone"); return receipt(d); });
    expect(r.sent).toHaveLength(2); expect(r.remaining).toBe(2);
    expect(loadQueue(s).map((d) => d.client_id)).toEqual([3, 4].map((i) => draft(i).client_id));
  });
  it("drops a report the service refuses for good, and carries on", async () => {
    const s = kv();
    for (let i = 1; i <= 3; i++) await sendOrQueue(s, draft(i), offline);
    const r = await flushQueue(s, async (d) => { if (d.client_id === draft(2).client_id) throw new CivicApiError(422, "outside_area", "outside"); return receipt(d); });
    expect(r.sent).toHaveLength(2); expect(r.dropped).toHaveLength(1); expect(r.remaining).toBe(0);
  });
  it("keeps everything when the service says 'too many' (429)", async () => {
    const s = kv();
    await sendOrQueue(s, draft(1), offline); await sendOrQueue(s, draft(2), offline);
    const r = await flushQueue(s, refuse(429, "rate_limited"));
    expect(r.sent).toHaveLength(0); expect(r.remaining).toBe(2); expect(r.dropped).toHaveLength(0);
  });
  it("drops a sighting older than 7 days without calling the service", async () => {
    const s = kv(); let calls = 0;
    await sendOrQueue(s, draft(1, 8 * 24 * 3600 * 1000), offline);
    const r = await flushQueue(s, async (d) => { calls++; return receipt(d); });
    expect(calls).toBe(0); expect(r.dropped).toHaveLength(1); expect(loadQueue(s)).toEqual([]);
  });
  it("survives damaged storage", async () => {
    const s = kv(); s.setItem("prithvi.civic.queue.v1", "{not json");
    expect(loadQueue(s)).toEqual([]);
    expect((await flushQueue(s, ok)).sent).toEqual([]);
  });
});
