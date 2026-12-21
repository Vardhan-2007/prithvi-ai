import { useEffect, useState } from "react";
import { useT } from "../components/i18n/i18n";
import { useStore } from "../store";
import { civic, CivicApiError } from "./api";
import { loadMine } from "./queue";
import { deviceKV } from "./useQueue";
import { LabelChip, StatusChip, DemoTag } from "./bits";
import type { Tracked } from "./types";

export function TrackPanel({ initial }: { initial: string }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const [ref, setRef] = useState(initial);
  const [data, setData] = useState<Tracked | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const mine = loadMine(deviceKV);

  const look = async (r: string) => {
    const q = r.trim(); if (!q) return;
    setBusy(true); setErr(""); setData(null);
    try { setData(await civic.track(q)); }
    catch (e) { setErr(e instanceof CivicApiError ? e.message : t("tk.offline")); }
    finally { setBusy(false); }
  };
  useEffect(() => { if (initial) { setRef(initial); void look(initial); } }, [initial]);   // eslint-disable-line react-hooks/exhaustive-deps
  const when = (iso: string) => new Date(iso).toLocaleString(lang === "te" ? "te-IN" : "en-IN", { dateStyle: "medium", timeStyle: "short" });

  return (
    <section className="civic-card">
      <h2>{t("tk.title")}</h2>
      <form className="civic-row" onSubmit={(e) => { e.preventDefault(); void look(ref); }}>
        <label className="field grow">{t("tk.input")}
          <input type="text" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="KKD-261221-7QX4M2" autoCapitalize="characters" autoComplete="off" spellCheck={false} />
        </label>
        <button className="btn primary" type="submit" disabled={busy || !ref.trim()}>{busy ? t("tk.loading") : t("tk.go")}</button>
      </form>
      {err ? <p className="alert" role="alert">{err}</p> : null}
      {data ? (
        <div className="tracked" aria-live="polite">
          <p className="ref sm">{data.ref}</p>
          <p><StatusChip status={data.status} /> <LabelChip label={data.data_status} /> {data.is_synthetic ? <DemoTag /> : null}</p>
          <p className="muted">{t(`kind.${data.kind}`)} · {t(`depth.${data.depth_class}`)}</p>
          <h3>{t("tk.history")}</h3>
          <ol className="timeline">
            {data.timeline.map((e, i) => (
              <li key={i}><b>{t(`st.${e.status}`)}</b> <span className="muted">{when(e.at)}</span>{e.note ? <p>{e.note}</p> : null}</li>
            ))}
          </ol>
          <p className="hint">{t("tk.note")}</p>
        </div>
      ) : null}
      <h3>{t("tk.mine")}</h3>
      {mine.length === 0 ? <p className="muted">{t("tk.mine.none")}</p> : (
        <ul className="mine">{mine.map((m) => (
          <li key={m.ref}><button className="linklike" onClick={() => { setRef(m.ref); void look(m.ref); }}>{m.ref}</button> <span className="muted">{t(`kind.${m.kind}`)} · {when(m.created_at)}</span></li>
        ))}</ul>
      )}
    </section>
  );
}
