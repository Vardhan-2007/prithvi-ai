import { useEffect, useState } from "react";
import { useStore } from "../../store";
import { useT } from "../../components/i18n/i18n";
import { api, type AgentAlert, type AgentRun } from "../../components/api/client";
import { agentBadge, agentErrorKey } from "./agentView";

const HOURS = [24, 48, 72] as const;

export function AgentTab() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const selectZone = useStore((s) => s.selectZone);
  const [hours, setHours] = useState<(typeof HOURS)[number]>(24);
  const [run, setRun] = useState<AgentRun | null>(null);
  const [alerts, setAlerts] = useState<AgentAlert[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { api.agentAlerts().then((r) => setAlerts(r.alerts)).catch(() => undefined); }, []);

  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.agentRun(hours, lang);
      setRun(r);
      setAlerts(await api.agentAlerts().then((x) => x.alerts).catch(() => r.alerts));
    } catch (x) { setErr(agentErrorKey(x)); }
    setBusy(false);
  };
  const badge = run ? agentBadge(run) : null;

  return (
    <div className="stack">
      <section className="card">
        <div className="card-kicker">{t("ag.title")}{badge ? <span className="tag">{t(badge.key, badge.params)}</span> : null}</div>
        <p className="muted small">{t("ag.intro")}</p>
        <div className="kv">
          <span>{t("ag.hours")}</span>
          <div className="seg">{HOURS.map((h) => <button key={h} className={h === hours ? "on" : ""} onClick={() => setHours(h)}>{h} h</button>)}</div>
        </div>
        <button className="btn primary" onClick={() => { void go(); }} disabled={busy}>{busy ? t("ag.running") : t("ag.run")}</button>
        {err ? <p className="hint warn-text">{t(err)}</p> : null}
        <p className="fineprint">{t("ag.disclaimer")}</p>
      </section>

      {run ? (
        <>
          <section className="card">
            <div className="card-kicker">{t("ag.steps")}<span className="muted">{run.duration_s} s</span></div>
            <ol className="agent-steps">
              {run.steps.map((s) => (
                <li key={s.step}>
                  <div><b>{s.tool}</b>(<code>{JSON.stringify(s.input)}</code>) <span className="tag">{t(`ag.by.${s.by}`)}</span></div>
                  <div className="muted small agent-out">{s.output_summary}</div>
                </li>
              ))}
            </ol>
            {run.what_if_storm ? <p className="hint">{t("ag.whatIf")}</p> : null}
            {run.notes.length ? <><div className="card-kicker mt">{t("ag.notes")}</div>{run.notes.map((n, i) => <p key={i} className="hint">{n}</p>)}</> : null}
          </section>

          {run.top_zones.length ? (
            <section className="card">
              <div className="card-kicker">{t("ag.zones")}</div>
              {run.top_zones.map((z) => (
                <div className="kv" key={z.zone_id}>
                  <span><button className="chip" onClick={() => selectZone(z.zone_id, true)}>{z.street ?? z.zone_id}</button> <small className="muted">{z.zone_id} · {z.index}</small></span>
                  <small className="muted">{z.main_factor}</small>
                </div>
              ))}
            </section>
          ) : null}

          {run.brief ? (
            <section className="card">
              <div className="card-kicker">{t("ag.brief")}</div>
              <p className="agent-brief">{run.brief.text}</p>
              <p className="fineprint">{t(run.brief.by === "granite" ? "ag.brief.granite" : "ag.brief.template")}</p>
            </section>
          ) : null}
        </>
      ) : null}

      <section className="card">
        <div className="card-kicker">{t("ag.alerts")}<span className="tag sim">{t("ag.demo")}</span></div>
        {alerts.length ? alerts.slice(0, 8).map((a, i) => (
          <div key={i} className="small"><span className="muted">{a.ts.replace("T", " ").replace("Z", " UTC")} · {a.ward}</span><br />{a.message}</div>
        )) : <p className="muted small">{t("ag.noAlerts")}</p>}
        <p className="fineprint">{t("ag.demoNote")}</p>
      </section>
    </div>
  );
}
