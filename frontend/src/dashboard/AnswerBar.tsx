// One plain answer above the map: how ready to be, for which storm, and where to start.
import { useStore } from "../store";
import { useT } from "../components/i18n/i18n";
import { Icon } from "../components/Icons";
import { usePriorityPlaces } from "../components/usePriorityPlaces";
import { max24hMm, rainClass, stageFor } from "../scenarios/engine/readiness";

export function AnswerBar() {
  const t = useT();
  const res = useStore((s) => s.result)!;
  const select = useStore((s) => s.selectZone); const setTab = useStore((s) => s.setTab);
  const { brief, places } = usePriorityPlaces();
  if (!brief) return null;
  const sc = res.scenario;
  const stage = stageFor(rainClass(max24hMm(sc)), brief.counts.sure);
  const n = brief.counts.sure + brief.counts.maybe;
  const blocked = res.inletOpen.filter((o) => !o).length;

  return (
    <section className={`answer ${stage}`} aria-label={t("ans.label")}>
      <span className="answer-icon"><Icon name={stage === "routine" ? "check" : "alert"} size={26} /></span>
      <div className="answer-stage">
        <b>{t(`ct.stage.${stage}`)}</b>
        <small>{t("ans.storm", { mm: sc.rainfallMm, h: sc.durationH, b: blocked, total: res.inletOpen.length })}</small>
        {res.stage !== "final" ? <small><em>{t("ans.running")}</em></small> : null}
      </div>
      <div className="answer-body">
        <p>
          <b>{n > 1 ? t("ans.places", { n }) : n === 1 ? t("ans.placeOne") : t("ans.none")}</b>
          {places.length ? <span> {t("ans.first")}</span> : null}
        </p>
        {places.length ? (
          <ol>
            {places.slice(0, 3).map((p, i) => <li key={p.zoneId}><button onClick={() => select(p.zoneId)}><i>{i + 1}</i>{p.label}{p.spots > 1 ? <small>{t("ans.spots", { n: p.spots })}</small> : null}</button></li>)}
          </ol>
        ) : null}
      </div>
      <button className="btn primary answer-cta" onClick={() => setTab("control")}><Icon name="list" />{t("ans.list")}</button>
    </section>
  );
}
