import type { AssistantReply } from "../../components/api/client";

/** Which engine wrote an answer, as an i18n key + params. Anything not explicitly from Granite is labelled offline/extractive. */
export function answerBadge(a: AssistantReply): { key: "as.granite" | "as.offline"; params?: Record<string, string> } {
  return a.mode === "granite-rag" ? { key: "as.granite", params: { model: a.model_id ?? "IBM Granite" } } : { key: "as.offline" };
}
