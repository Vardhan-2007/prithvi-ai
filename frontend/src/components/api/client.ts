import type { SensorRow } from "../../scenarios/engine/sensors";

// Optional FastAPI backend. The app is fully usable without it (local engine fallback), but when the API
// is reachable the assistant and exports go through it - matching the contract in docs/contracts/openapi.json.
// Dev: defaults to the local API. Production: no API unless VITE_API_URL is set at build time, so a deployed site never
// probes the visitor's own localhost.
const BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? (import.meta.env.DEV ? "http://127.0.0.1:8000" : "")).replace(/\/+$/, "");

async function j<T>(path: string, init?: RequestInit, timeout = 4000): Promise<T> {
  if (!BASE) throw new Error("API not configured");
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(`${BASE}${path}`, { ...init, signal: ctl.signal, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
    if (!r.ok) throw new Error(`${r.status}`);
    return (await r.json()) as T;
  } finally { clearTimeout(t); }
}

export interface Citation { n: number; doc_id: string; title: string; publisher: string; url: string; kind: string }
export interface AssistantReply {
  answer: string; citations: Citation[]; abstained: boolean;
  // set by the API: "granite-rag" = IBM Granite on watsonx.ai wrote the answer from the cited sources; "extractive" = sentences copied from them
  mode?: "granite-rag" | "extractive"; model_id?: string | null; answer_language?: "en" | "te";
}
export interface AiStatus { provider: "ibm-watsonx" | "local"; model_id: string | null }

// Flood Ops agent (backend only): the step trace of one morning check
export interface AgentStep { step: number; tool: string; input: Record<string, unknown>; output_summary: string; by: "granite" | "plan" }
export interface AgentAlert { ts: string; ward: string; message: string; channel: string; demo: true; sent: false }
export interface AgentZone { zone_id: string; street: string | null; index: number; band: string; main_factor: string; reason: string; blocked_inlets: string[]; facilities_nearby: string[] }
export interface AgentRun {
  mode: "granite-tool-calling" | "granite+plan" | "offline-plan"; model_id: string | null;
  steps: AgentStep[]; brief: { text: string; language: "en" | "te"; by: "granite" | "template"; model_id: string | null } | null;
  alerts: AgentAlert[]; notes: string[]; scenario_id: string | null; what_if_storm: boolean; top_zones: AgentZone[]; duration_s: number; status: string;
}

export interface SensorFeed { threshold_cm: number; stale_after_min: number; sensors: SensorRow[]; status: string }

export const api = {
  health: () => j<{ status: string; version: string }>("/health", undefined, 1500),
  // generous timeout: a Granite answer (plus a translation step for Telugu) can take several seconds
  assistant: (query: string, live_context?: string, answer_language: "en" | "te" = "en") =>
    j<AssistantReply>("/api/v1/assistant/query", { method: "POST", body: JSON.stringify({ query, live_context, answer_language }) }, 30000),
  // the agent runs a 12 h flood simulation on the server: allow for a slow free-tier host
  agentRun: (hours: number, language: "en" | "te") =>
    j<AgentRun>("/api/v1/agent/run", { method: "POST", body: JSON.stringify({ area_id: "pilot_kakinada_01", hours, language }) }, 180000),
  agentAlerts: () => j<{ demo: true; sent: false; alerts: AgentAlert[] }>("/api/v1/agent/alerts", undefined, 8000),
  sensors: () => j<SensorFeed>("/api/v1/sensors", undefined, 8000),
  aiStatus: () => j<AiStatus>("/api/v1/ai/status", undefined, 4000),
  // Live mode forecast; generous timeout because the free backend may be waking up
  forecast: (hours: number) => j<unknown>(`/api/v1/areas/pilot_kakinada_01/forecast?hours=${hours}`, undefined, 20000),
  replay: (date: string) => j<unknown>(`/api/v1/areas/pilot_kakinada_01/replay?date=${date}`, undefined, 25000),
  scenario: (body: unknown) => j<{ scenario_id: string; summary: Record<string, number>; mean_index: number }>("/api/v1/scenarios", { method: "POST", body: JSON.stringify(body) }, 8000),
};
