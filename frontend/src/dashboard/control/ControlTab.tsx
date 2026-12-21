import { useMemo, useState } from "react";
import { useStore } from "../../store";
import { tr, useT, type Lang } from "../../components/i18n/i18n";
import { loadPref, savePref } from "../../components/prefs";
import { BriefSheet, useBrief } from "../risk/BriefSheet";
import { download } from "../risk/export";
import { AiDraftCard } from "./AiDraftCard";
import { briefingBody } from "../../scenarios/engine/aiBrief";
import { actionText, type BriefItem } from "../../scenarios/engine/brief";
import { nearestStreet, placeLabel } from "../../scenarios/engine/places";
import { max24hMm, rainClass, refNumber, stageFor, type Stage } from "../../scenarios/engine/readiness";
import {
  STATUSES, actionPlaces, buildTasks, loadTaskStates, saveTaskStates, taskSummary, tasksCsv, updateTask,
  type Status, type Task, type TaskStates,
} from "../../scenarios/engine/actions";
import { capXml, type CapText } from "../../scenarios/engine/cap";

/** National and Andhra Pradesh numbers. 1070 and the toll-free number are as listed on apsdma.ap.gov.in. */
export const HELPLINES = [
  { number: "112", key: "ct.help.all" },
  { number: "101", key: "ct.help.fire" },
  { number: "108", key: "ct.help.ambulance" },
  { number: "1070", key: "ct.help.state" },
  { number: "1800-425-0101", key: "ct.help.apsdma" },
];
const SHOWN_PLACES = 5;

/** Control Room: how ready to be, what to do, who is doing it, and whom to call. */
export function ControlTab() {
  const t = useT();
  const ds = useStore((s) => s.ds)!; const res = useStore((s) => s.result)!;
  const select = useStore((s) => s.selectZone);
  const brief = useBrief(ds.zones.zones.length);   // every flagged place, not only the six on the printed brief
  const [states, setStates] = useState<TaskStates>(loadTaskStates);
  const [saveFailed, setSaveFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [room, setRoom] = useState(() => loadPref("controlRoom"));

  const { places, standby } = useMemo(() => (brief ? actionPlaces(brief) : { places: [], standby: 0 }), [brief]);
  const tasks = useMemo(() => buildTasks(places), [places]);
  const shelters = useMemo(() => {
    if (!brief) return [];
    const size = ds.zones.size_m;
    const zoneAt = new Map(ds.zones.zones.map((z) => [`${z.ix},${z.iy}`, z.id]));
    return ds.facilities.filter((f) => f.category === "shelter")
      .filter((f) => (brief.byZone[zoneAt.get(`${Math.floor(f.x / size)},${Math.floor(f.y / size)}`) ?? ""] ?? "no") === "no")
      .map((f) => ({ f, street: nearestStreet(ds, f.x, f.y)?.name ?? null }));
  }, [ds, brief]);
  if (!brief) return null;

  const sc = res.scenario;
  const mm = max24hMm(sc), cls = rainClass(mm), stage: Stage = stageFor(cls, brief.counts.sure);
  const sum = taskSummary(tasks, states);
  const label = (p: BriefItem) => placeLabel(ds, p.zoneId, t("place.near"));

  const change = (ids: string[], patch: { status?: Status; owner?: string }) => {
    const now = new Date().toISOString();
    const next = ids.reduce((acc, id) => updateTask(acc, id, patch, now), states);
    setStates(next); setSaveFailed(!saveTaskStates(next));
  };
  const clearAll = () => { setStates({}); setSaveFailed(!saveTaskStates({})); setConfirmClear(false); };

  const downloadCsv = () => {
    const now = new Date();
    download(`prithvi_action_list.csv`, "text/csv;charset=utf-8", tasksCsv(refNumber(now), tasks, states, {
      head: ["ct.csv.ref", "ct.csv.priority", "ct.csv.place", "ct.csv.zone", "ct.csv.lat", "ct.csv.lon", "ct.csv.team", "ct.csv.job", "ct.csv.certainty", "ct.csv.owner", "ct.csv.status", "ct.csv.updated"].map((k) => t(k)),
      place: label, team: (x) => t(`ct.team.${x}`), job: (a) => actionText(a, t), certainty: (c) => t(`br.cert.${c}`), status: (s) => t(`ct.status.${s}`),
    }));
  };
  const downloadCap = () => {
    const now = new Date();
    const names = [...new Set(places.map((p) => p.street).filter((x): x is string => !!x))].slice(0, 6).join(", ");   // street names only
    const text = (lang: Lang, language: string): CapText => {
      const p = { stage: tr(lang, `ct.stage.${stage}`), mm, sure: brief.counts.sure, maybe: brief.counts.maybe, places: names || tr(lang, "ct.cap.noPlaces") };
      return {
        language, event: tr(lang, "ct.cap.event"), senderName: tr(lang, "ct.cap.sender"), headline: tr(lang, "ct.cap.headline", p),
        description: tr(lang, "ct.cap.description", p), instruction: tr(lang, `ct.sop.${stage}`).split("|").join(" "), areaDesc: tr(lang, "br.area"),
      };
    };
    download(`prithvi_draft_alert_CAP.xml`, "application/cap+xml",
      capXml({ identifier: refNumber(now), sent: now, stage, bbox: ds.meta.bbox, texts: [text("en", "en-IN"), text("te", "te-IN")] }));
  };

  const shown = showAll ? places : places.slice(0, SHOWN_PLACES);
  const tasksOf = (p: BriefItem): Task[] => tasks.filter((x) => x.item.zoneId === p.zoneId);

  return (
    <div className="stack">
      <section className={`card stage-card ${stage}`} aria-live="polite">
        <div className="card-kicker">{t("ct.title")}</div>
        <div className="stage-name">{t(`ct.stage.${stage}`)}</div>
        <p>{t("ct.rainLine", { mm, cls: t(`ct.rain.${cls}`) })}</p>
        <ul className="why">{t(`ct.sop.${stage}`).split("|").map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="fineprint">{t("ct.stageRule")} {res.stage === "final" ? "" : t("br.stageProv")}</p>
      </section>

      <section className="card">
        <div className="card-kicker">{t("ct.glance")}</div>
        <div className="stat-grid">
          <div><b>{brief.counts.sure}</b><span>{t("ct.n.sure")}</span></div>
          <div><b>{brief.counts.maybe}</b><span>{t("ct.n.maybe")}</span></div>
          <div><b>{sum.drains}</b><span>{t("ct.n.drains")}</span></div>
          <div><b>{sum.pumps}</b><span>{t("ct.n.pumps")}</span></div>
          <div><b>{sum.facilities}</b><span>{t("ct.n.facilities")}</span></div>
          <div><b>{sum.done}/{sum.total}</b><span>{t("ct.n.done")}</span></div>
        </div>
        <div className="row">
          <button className="btn primary" onClick={() => setSheet(true)}>{t("br.open")}</button>
        </div>
      </section>

      <AiDraftCard settled={res.stage === "final"} body={briefingBody({
        stage, rainMm: sc.rainfallMm, durationH: sc.durationH, blockageFrac: sc.blockageFrac,
        sure: brief.counts.sure, maybe: brief.counts.maybe, drains: sum.drains, pumps: sum.pumps, places,
      })} />

      <section className="card">
        <div className="card-kicker">{t("ct.actions")}</div>
        {places.length === 0 ? <p className="muted small">{t("ct.noActions")}</p> : (
          <>
            <progress className="task-progress" max={sum.total} value={sum.done} aria-label={t("ct.n.done")} />
            <p className="muted small">{t("ct.progress", { done: sum.done, doing: sum.doing, total: sum.total })}</p>
            {shown.map((p) => {
              const own = tasksOf(p);
              const name = label(p);
              return (
                <div className="task-place" key={p.zoneId}>
                  <div className="task-head">
                    <button className="link" onClick={() => select(p.zoneId, false)}>{name}</button>
                    {name !== p.zoneId ? <span className="muted small">{p.zoneId}</span> : null}
                    <span className={`cert ${p.certainty}`}>{t(`br.cert.${p.certainty}`)}</span>
                  </div>
                  <input className="task-owner" value={states[own[0]?.id]?.owner ?? ""} placeholder={t("ct.owner")} aria-label={`${t("ct.owner")}: ${name} ${p.zoneId}`}
                    maxLength={60} onChange={(e) => change(own.map((x) => x.id), { owner: e.target.value })} />
                  {own.map((x) => {
                    const status = states[x.id]?.status ?? "todo";
                    return (
                      <div className={`task ${status}`} key={x.id}>
                        <span><b>{t(`ct.team.${x.team}`)}</b> · {actionText(x.action, t)}</span>
                        <select value={status} aria-label={`${actionText(x.action, t)} (${name})`} onChange={(e) => change([x.id], { status: e.target.value as Status })}>
                          {STATUSES.map((s) => <option key={s} value={s}>{t(`ct.status.${s}`)}</option>)}
                        </select>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {places.length > SHOWN_PLACES ? <button className="btn ghost" onClick={() => setShowAll(!showAll)}>{showAll ? t("ct.showFewer") : t("ct.showAll", { n: places.length })}</button> : null}
            {standby > 0 ? <p className="hint">{t("ct.standby", { n: standby })}</p> : null}
            <div className="row wrap">
              <button className="btn" onClick={downloadCsv}>{t("ct.csv")}</button>
              <button className="btn" onClick={() => (confirmClear ? clearAll() : setConfirmClear(true))} onBlur={() => setConfirmClear(false)}>{t(confirmClear ? "ct.clearConfirm" : "ct.clear")}</button>
            </div>
          </>
        )}
        {saveFailed ? <p className="hint warn-text">{t("ct.saveFailed")}</p> : null}
        <p className="fineprint">{t("ct.localOnly")}</p>
      </section>

      <section className="card">
        <div className="card-kicker">{t("ct.cap.title")}</div>
        <p className="muted small">{t("ct.cap.intro")}</p>
        <button className="btn" onClick={downloadCap}>{t("ct.cap.download")}</button>
      </section>

      <section className="card">
        <div className="card-kicker">{t("ct.shelters")}</div>
        {shelters.length === 0 ? <p className="muted small">{t("ct.noShelters")}</p> : (
          <ul className="list">
            {shelters.map(({ f, street }) => (
              <li key={f.id}><span className="dot shelter" />{t(`ct.amenity.${f.amenity}`)}{street ? ` · ${t("place.near")} ${street}` : ""}
                <span className="muted small"> · {(ds.meta.origin.lat + f.y / ds.meta.m_per_deg.lat).toFixed(5)}, {(ds.meta.origin.lon + f.x / ds.meta.m_per_deg.lon).toFixed(5)}</span></li>
            ))}
          </ul>
        )}
        <p className="fineprint">{t("ct.shelterNote")}</p>
      </section>

      <section className="card">
        <div className="card-kicker">{t("ct.help.title")}</div>
        {HELPLINES.map((h) => (
          <div className="kv" key={h.number}><span>{t(h.key)}</span><b><a href={`tel:${h.number.replaceAll("-", "")}`}>{h.number}</a></b></div>
        ))}
        <label className="field room"><span>{t("ct.help.room")}</span>
          <input value={room} maxLength={40} placeholder={t("ct.help.roomHint")} onChange={(e) => { setRoom(e.target.value); savePref("controlRoom", e.target.value); }} />
        </label>
      </section>
      {sheet ? <BriefSheet onClose={() => setSheet(false)} /> : null}
    </div>
  );
}
