import { useMemo, useState } from "react";
import { useStore } from "../store";
import { useT } from "../components/i18n/i18n";
import { AreaMap } from "../components/AreaMap";
import { mainStreets } from "../scenarios/engine/streets";
import { civic, serviceConfigured } from "./api";
import { latLonToXy, insidePilot, nearestStreet, xyToLatLon } from "./geo";
import { newClientId, sendOrQueue } from "./queue";
import { queueChanged, deviceKV } from "./useQueue";
import { DEPTHS, KINDS, type Depth, type Kind, type Receipt } from "./types";

type Outcome =
  | { kind: "none" } | { kind: "sending" }
  | { kind: "sent"; receipt: Receipt } | { kind: "queued" } | { kind: "error"; text: string };
const WHEN = [0, 1, 3, 24];

export function ReportForm({ onTrack }: { onTrack: (ref: string) => void }) {
  const t = useT();
  const ds = useStore((s) => s.ds)!; const res = useStore((s) => s.result)!; const lang = useStore((s) => s.lang);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [kind, setKind] = useState<Kind>("water_on_road");
  const [depth, setDepth] = useState<Depth>("unknown");
  const [when, setWhen] = useState(0);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [out, setOut] = useState<Outcome>({ kind: "none" });
  const [copied, setCopied] = useState(false);
  const streets = useMemo(() => mainStreets(ds, 14, 90).sort((a, b) => a.name.localeCompare(b.name)), [ds]);
  const [clientId, setClientId] = useState(newClientId);     // one id per report: pressing Send twice cannot make two
  const near = pos ? nearestStreet(ds, pos.x, pos.y) : null;

  const choose = (x: number, y: number) => { setPos({ x, y }); setMsg(""); };
  const locate = () => {
    if (!navigator.geolocation) { setMsg(t("rf.locFail")); return; }
    setMsg(t("rf.locating"));
    navigator.geolocation.getCurrentPosition(
      (p) => { const q = latLonToXy(ds, p.coords.latitude, p.coords.longitude); if (insidePilot(ds, q.x, q.y)) choose(q.x, q.y); else setMsg(t("rf.locOutside")); },
      () => setMsg(t("rf.locFail")), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  };

  const submit = async () => {
    if (!pos) { setMsg(t("rf.needPlace")); return; }
    setOut({ kind: "sending" });
    const { lat, lon } = xyToLatLon(ds, pos.x, pos.y);
    const seen = new Date(Date.now() - when * 3600 * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
    const r = await sendOrQueue(deviceKV, { client_id: clientId, lat, lon, kind, depth_class: depth, description: text.trim(), lang, observed_at: seen }, civic.submit);
    queueChanged();
    if (r.kind === "sent") setOut({ kind: "sent", receipt: r.receipt });
    else if (r.kind === "queued") setOut({ kind: "queued" });
    else if (r.kind === "queue_full") setOut({ kind: "error", text: t("rf.queueFull") });
    else setOut({ kind: "error", text: t("rf.refused", { why: r.message }) });
  };
  const again = () => { setOut({ kind: "none" }); setClientId(newClientId()); setText(""); setPos(null); setMsg(""); setCopied(false); };

  if (out.kind === "sent") {
    const { ref } = out.receipt;
    return (
      <section className="civic-card done" aria-live="polite">
        <h2>{t("rf.done")}</h2>
        {out.receipt.already_received ? <p className="muted">{t("rf.done.again")}</p> : null}
        <p className="ref-label">{t("rf.refLabel")}</p>
        <p className="ref" aria-label={`${t("rf.refLabel")} ${ref}`}>{ref}</p>
        <p>{t("rf.refKeep")}</p>
        <div className="civic-actions">
          <button className="btn" onClick={() => { void navigator.clipboard?.writeText(ref).then(() => setCopied(true)).catch(() => undefined); }}>{copied ? t("rf.copied") : t("rf.copy")}</button>
          <button className="btn primary" onClick={() => onTrack(ref)}>{t("rf.follow")}</button>
          <button className="btn" onClick={again}>{t("rf.another")}</button>
        </div>
      </section>
    );
  }
  if (out.kind === "queued") {
    return (
      <section className="civic-card done" aria-live="polite">
        <h2>{t("rf.queued")}</h2>
        {!serviceConfigured() ? <p className="muted">{t("cz.notConnected")}</p> : null}
        <div className="civic-actions"><button className="btn" onClick={again}>{t("rf.another")}</button></div>
      </section>
    );
  }

  return (
    <form className="civic-card" onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate>
      <fieldset>
        <legend>{t("rf.where")}</legend>
        <p className="hint">{t("rf.where.help")}</p>
        <AreaMap ds={ds} result={res} marks={[]} plain title={t("rf.mapLabel")} onPick={choose} pin={pos} />
        <div className="civic-row">
          <button type="button" className="btn" onClick={locate}>{t("rf.useLoc")}</button>
          <label className="field grow">{t("rf.street")}
            <select value="" onChange={(e) => { const s = streets.find((x) => x.name === e.target.value); if (s) choose(s.x, s.y); }}>
              <option value="">{t("rf.street.none")}</option>
              {streets.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
            </select>
          </label>
        </div>
        <p className="place" role="status">{pos ? (near ? t("rf.near", { street: near.name, m: near.distM }) : t("rf.nearNone")) : t("rf.placeNone")}{msg ? <><br />{msg}</> : null}</p>
      </fieldset>

      <fieldset>
        <legend>{t("rf.what")}</legend>
        <div className="choice" role="radiogroup" aria-label={t("rf.what")}>
          {KINDS.map((k) => <label key={k} className={kind === k ? "on" : ""}><input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} />{t(`kind.${k}`)}</label>)}
        </div>
        <label className="field">{t("rf.depth")}
          <select value={depth} onChange={(e) => setDepth(e.target.value as Depth)}>{DEPTHS.map((d) => <option key={d} value={d}>{t(`depth.${d}`)}</option>)}</select>
        </label>
        <label className="field">{t("rf.when")}
          <select value={when} onChange={(e) => setWhen(Number(e.target.value))}>{WHEN.map((h) => <option key={h} value={h}>{t(`rf.when.${h}`)}</option>)}</select>
        </label>
        <label className="field">{t("rf.note")}
          <textarea rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
          <span className="hint">{t("rf.note.help")}</span>
        </label>
      </fieldset>

      {out.kind === "error" ? <p className="alert" role="alert">{out.text}</p> : null}
      <button type="submit" className="btn primary big" disabled={out.kind === "sending"}>{out.kind === "sending" ? t("rf.sending") : t("rf.submit")}</button>
    </form>
  );
}
