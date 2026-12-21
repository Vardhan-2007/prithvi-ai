import { describe, expect, it } from "vitest";
import { tr } from "../../components/i18n/i18n";
import { agentBadge, agentErrorKey } from "./agentView";

describe("flood ops agent view", () => {
  it("labels Granite tool calling with the model and the offline plan without one", () => {
    const g = agentBadge({ mode: "granite-tool-calling", model_id: "ibm/granite-4-h-small" });
    expect(tr("en", g.key, g.params)).toBe("Agent: IBM Granite tool-calling · ibm/granite-4-h-small");
    const m = agentBadge({ mode: "granite+plan", model_id: "ibm/granite-4-h-small" });
    expect(tr("en", m.key, m.params)).toContain("finished by the offline plan");
    const o = agentBadge({ mode: "offline-plan", model_id: null });
    expect(tr("en", o.key, o.params)).toBe("Agent: offline plan (fixed steps, no language model)");
    expect(tr("te", o.key)).not.toBe(o.key);
  });
  it("never claims Granite for an unknown mode", () => {
    const b = agentBadge({ mode: "something-else" as never, model_id: "x" });
    expect(b.key).toBe("ag.mode.offline-plan");
  });
  it("tells a busy agent apart from a missing API", () => {
    expect(agentErrorKey(new Error("429"))).toBe("ag.busy");
    expect(agentErrorKey(new Error("API not configured"))).toBe("ag.needsApi");
    expect(agentErrorKey(new Error("503"))).toBe("ag.needsApi");
  });
});
