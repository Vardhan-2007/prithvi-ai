// Calls to the report service. Every call can fail in two different ways, and the screens treat them differently:
//   NetworkError   - no answer (offline, service asleep, not connected): a report can wait on the device and be sent later
//   CivicApiError  - the service answered "no": show its message; sending the same thing again will not help
import { API_BASE } from "../components/api/client";
import type { CommunityReport, DeskDetail, DeskReport, DeskUser, Officer, Receipt, ReportDraft, Status, Tracked } from "./types";

export class NetworkError extends Error {}
export class CivicApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export const serviceConfigured = () => API_BASE !== "";

interface Opts { method?: "GET" | "POST"; body?: unknown; token?: string | null; timeout?: number }

export async function call<T>(path: string, o: Opts = {}): Promise<T> {
  if (!API_BASE) throw new NetworkError("The report service is not connected in this copy of the app.");
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), o.timeout ?? 25000);   // the free host can take ~20 s to wake
  let r: Response;
  try {
    r = await fetch(`${API_BASE}${path}`, {
      method: o.method ?? "GET", signal: ctl.signal,
      headers: { "Content-Type": "application/json", ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}) },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    });
  } catch { throw new NetworkError("No answer from the report service."); }
  finally { clearTimeout(timer); }
  let data: unknown = null;
  try { data = await r.json(); } catch { /* not JSON */ }
  if (r.ok) return data as T;
  if (r.status >= 500) throw new NetworkError(`The report service had a problem (${r.status}).`);      // treat like "no answer": safe to retry
  const d = data as { error?: string; message?: string; detail?: { msg?: string; loc?: string[] }[] } | null;
  const msg = d?.message ?? d?.detail?.map((x) => `${(x.loc ?? []).slice(1).join(".")}: ${x.msg}`).join("; ") ?? `Request refused (${r.status}).`;
  throw new CivicApiError(r.status, d?.error ?? "refused", msg);
}

export const civic = {
  submit: (d: ReportDraft) => call<Receipt>("/api/v1/reports", { method: "POST", body: d }),
  track: (ref: string) => call<Tracked>(`/api/v1/reports/${encodeURIComponent(ref.trim().toUpperCase())}`),
  community: () => call<{ note: string; reports: CommunityReport[] }>("/api/v1/reports/community"),
  login: (email: string, password: string) => call<{ token: string; expires_at: string; user: DeskUser }>("/api/v1/auth/login", { method: "POST", body: { email, password } }),
  logout: (token: string) => call<{ ok: boolean }>("/api/v1/auth/logout", { method: "POST", token }),
  me: (token: string) => call<DeskUser>("/api/v1/desk/me", { token }),
  list: (token: string, status?: Status) => call<{ note: string; reports: DeskReport[]; officers: Officer[] }>(`/api/v1/desk/reports${status ? `?status=${status}` : ""}`, { token }),
  detail: (token: string, ref: string) => call<DeskDetail>(`/api/v1/desk/reports/${encodeURIComponent(ref)}`, { token }),
  move: (token: string, ref: string, body: { to: Status; note?: string; public_note?: boolean; assign_to?: number | null; duplicate_of?: string | null }) =>
    call<Tracked>(`/api/v1/desk/reports/${encodeURIComponent(ref)}/move`, { method: "POST", token, body }),
};
