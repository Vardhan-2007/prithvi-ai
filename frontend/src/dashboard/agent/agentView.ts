import type { AgentRun } from "../../components/api/client";

/** i18n key + params for the agent badge: says plainly whether IBM Granite chose the steps or the fixed offline plan ran. */
export function agentBadge(run: Pick<AgentRun, "mode" | "model_id">): { key: string; params?: Record<string, string> } {
  const known = ["granite-tool-calling", "granite+plan", "offline-plan"];
  const mode = known.includes(run.mode) ? run.mode : "offline-plan";
  return mode === "offline-plan" ? { key: "ag.mode.offline-plan" } : { key: `ag.mode.${mode}`, params: { model: run.model_id ?? "IBM Granite" } };
}

/** Map an API failure to a message key: busy (429) vs. API not reachable / not configured. */
export function agentErrorKey(err: unknown): "ag.busy" | "ag.needsApi" {
  return err instanceof Error && err.message === "429" ? "ag.busy" : "ag.needsApi";
}
