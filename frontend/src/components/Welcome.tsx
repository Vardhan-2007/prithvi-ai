// The first screen: what problem this is, who it is for, and what the tool answers. Everything on the map and every
// number comes from the dataset and the current practice storm.
import { useStore } from "../store";
import { useT } from "./i18n/i18n";
import { AreaMap } from "./AreaMap";
import { Icon, type IconName } from "./Icons";
import { usePriorityPlaces } from "./usePriorityPlaces";

/** News reports of waterlogging inside the pilot area (data/validation/observed_waterlogging.json). */
export const PAST_FLOODS = [
  { date: "2026-06-28", streets: "Main Road · Sambamurthy Nagar · Cinema Road", key: "home.past.monsoon", url: "https://www.deccanchronicle.com/southern-states/andhra-pradesh/downpour-floods-low-lying-areas-in-kakinada-rajamahendravaram-1966950" },
  { date: "2026-11-02", streets: "Temple Street · Main Road · Cinema Street · Sambamurthy Nagar", key: "home.past.murasu", url: "https://www.deccanchronicle.com/southern-states/andhra-pradesh/rains-due-to-cyclone-murasu-inundate-godavari-districts-disrupt-power-supply-2001473" },
];

const QUESTIONS: { icon: IconName; k: string }[] = [{ icon: "drain", k: "home.q1" }, { icon: "pump", k: "home.q2" }, { icon: "street", k: "home.q3" }];
const STEPS: { icon: IconName; k: string }[] = [{ icon: "rain", k: "home.s1" }, { icon: "cube", k: "home.s2" }, { icon: "list", k: "home.s3" }, { icon: "send", k: "home.s4" }];

export function Welcome() {
  const t = useT();
  const ds = useStore((s) => s.ds)!; const res = useStore((s) => s.result)!;
  const lang = useStore((s) => s.lang);
  const enter = useStore((s) => s.enterApp); const goTo = useStore((s) => s.goTo);
  const setDemo = useStore((s) => s.setDemo); const setHowTo = useStore((s) => s.setHowTo);
  const { places } = usePriorityPlaces();
  const title = t("home.mapTitle");
  const date = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(lang === "te" ? "te-IN" : "en-IN", { day: "numeric", month: "long", year: "numeric" });

  return (
    <main className="home" id="results" tabIndex={-1}>
      <div className="home-inner">
        <section className="home-hero">
          <div className="home-copy">
            <p className="home-kicker">{t("home.kicker")}</p>
            <h1>{t("home.title")}</h1>
            <p className="home-lead">{t("home.lead")}</p>
            <ul className="home-qs">
              {QUESTIONS.map((q) => (
                <li key={q.k}><span className="home-ic"><Icon name={q.icon} size={22} /></span><span><b>{t(q.k)}</b><small>{t(`${q.k}p`)}</small></span></li>
              ))}
            </ul>
            <div className="home-cta">
              <button className="btn primary big" onClick={enter}>{t("home.open")} <Icon name="arrow" /></button>
              <button className="btn big" onClick={() => { enter(); setDemo(true); }}><Icon name="play" size={14} /> {t("home.demo")}</button>
              <button className="btn big" onClick={() => setHowTo(true)}><Icon name="help" /> {t("nav.how")}</button>
            </div>
            <div className="home-report">
              <button className="btn big report-cta" onClick={() => goTo("report")}><Icon name="send" /> {t("home.report.cta")}</button>
              <p>{t("home.report.p")}</p>
            </div>
            <p className="home-honest">{t("home.honest")}</p>
          </div>
          <figure className="home-map">
            <AreaMap ds={ds} result={res} marks={places.slice(0, 3)} title={title} />
            <figcaption>
              <b>{title}</b>
              <span>{t("home.mapSub", { mm: res.scenario.rainfallMm, h: res.scenario.durationH })}{res.stage !== "final" ? <em> {t("ans.running")}</em> : null}</span>
              <span className="am-key">
                <span><i className="k higher" />{t("band.higher")}</span><span><i className="k highest" />{t("band.highest")}</span>
                <span><i className="k num">1</i>{t("home.keyFirst")}</span>
                <span><i className="k health" />{t("home.keyHealth")}</span><span><i className="k emergency" />{t("home.keyEmergency")}</span><span><i className="k shelter" />{t("home.keyShelter")}</span>
              </span>
              {places.length ? <ol className="home-first">{places.slice(0, 3).map((p) => <li key={p.zoneId}>{p.label}{p.spots > 1 ? <small> · {t("ans.spots", { n: p.spots })}</small> : null}</li>)}</ol> : null}
            </figcaption>
          </figure>
        </section>

        <section className="home-past" aria-labelledby="past-h">
          <h2 id="past-h">{t("home.past")}</h2>
          <p className="muted">{t("home.pastP")}</p>
          <div className="home-past-grid">
            {PAST_FLOODS.map((p) => (
              <article key={p.date}>
                <b>{date(p.date)}</b><span className="muted">{t(p.key)}</span>
                <p>{p.streets}</p>
                <a href={p.url} target="_blank" rel="noreferrer">Deccan Chronicle</a>
              </article>
            ))}
          </div>
        </section>

        <section className="home-how" aria-labelledby="how-h">
          <h2 id="how-h">{t("home.how")}</h2>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.k}><span className="home-ic"><Icon name={s.icon} size={24} /></span><b>{i + 1}. {t(s.k)}</b><small>{t(`${s.k}p`)}</small></li>
            ))}
          </ol>
          <p className="home-facts">{t("home.facts", { b: ds.buildings.length, r: ds.roads.length, f: ds.facilities.length, d: ds.inlets.length })}</p>
        </section>
      </div>
    </main>
  );
}
