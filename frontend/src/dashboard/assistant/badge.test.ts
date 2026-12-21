import { describe, expect, it } from "vitest";
import { tr } from "../../components/i18n/i18n";
import { answerBadge } from "./badge";

const base = { answer: "x [1]", citations: [], abstained: false };

describe("assistant answer badge", () => {
  it("labels a Granite RAG answer with the model", () => {
    const b = answerBadge({ ...base, mode: "granite-rag", model_id: "ibm/granite-4-h-small" });
    expect(tr("en", b.key, b.params)).toBe("Answered by IBM Granite on watsonx.ai (RAG, cited) · ibm/granite-4-h-small");
    expect(tr("te", b.key, b.params)).toContain("IBM Granite");
  });
  it("labels extractive, legacy and in-browser answers as offline", () => {
    for (const a of [{ ...base, mode: "extractive" as const }, base]) {
      const b = answerBadge(a);
      expect(tr("en", b.key, b.params)).toBe("Offline extractive answer");
      expect(tr("te", b.key)).not.toBe("as.offline");
    }
  });
});
