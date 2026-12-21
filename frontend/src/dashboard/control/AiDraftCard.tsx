import { useEffect, useState } from "react";
import { api, type AiDraft, type AiStatus } from "../../components/api/client";
import { useT } from "../../components/i18n/i18n";
import type { BriefingBody } from "../../scenarios/engine/aiBrief";

// kept outside the component so that switching tabs does not throw the draft away
let saved: { key: string; draft: AiDraft } | null = null;

/** Optional: IBM Granite puts the numbers on this screen into a short note. Hidden when there is no server. */
export function AiDraftCard({ body, settled }: { body: BriefingBody; settled: boolean }) {
  const t = useT();
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [kept, setKept] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    api.aiStatus().then((s) => { if (alive) setStatus(s); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  if (!status) return null;

  const key = JSON.stringify(body);
  const draft = kept?.key === key ? kept.draft : null;

  const write = async () => {
    setBusy(true); setError(""); setCopied(false);
    try {
      saved = { key, draft: await api.aiBriefing(body) };
      setKept(saved);
    } catch (e) {
      setError(t((e as Error).message === "429" ? "ai.busy" : "ai.failed"));
    } finally { setBusy(false); }
  };
  const copy = async () => {
    if (!draft) return;
    try { await navigator.clipboard.writeText(`${t("ai.label")}\n\n${draft.text}\n\n${draft.footer}`); setCopied(true); } catch { setError(t("ai.noCopy")); }
  };

  return (
    <section className="card ai-card">
      <div className="card-kicker">{t("ai.title")}</div>
      {!status.configured ? <p className="muted small">{t("ai.off")}</p> : (
        <>
          <p className="muted small">{t("ai.intro")}</p>
          <button className="btn" onClick={write} disabled={busy}>{t(busy ? "ai.writing" : "ai.write")}</button>
          {!settled ? <p className="hint">{t("ai.wait")}</p> : null}
          <div aria-live="polite">
            {draft ? (
              <>
                <p className="ai-label">{t("ai.label")}</p>
                <div className="ai-text" lang="en">{draft.text}{"\n\n"}<span className="muted">{draft.footer}</span></div>
                <p className="fineprint">{t("ai.checked")} · {draft.model}</p>
                <button className="btn ghost" onClick={copy}>{t(copied ? "ai.copied" : "ai.copy")}</button>
              </>
            ) : kept && !busy && !error ? <p className="hint">{t("ai.stale")}</p> : null}
            {error ? <p className="hint warn-text">{error}</p> : null}
          </div>
        </>
      )}
    </section>
  );
}
