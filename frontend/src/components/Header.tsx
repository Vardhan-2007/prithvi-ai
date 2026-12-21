import { useStore } from "../store";
import { useEffect, useState } from "react";
import { applyDisplay, loadPref, savePref, TEXT_SIZES, type Theme } from "./prefs";
import { useT } from "./i18n/i18n";
import { DemoTour } from "./DemoTour";
import { HowTo } from "./HowTo";
import { Icon } from "./Icons";

export function Header() {
  const t = useT();
  const lang = useStore((s) => s.lang); const setLang = useStore((s) => s.setLang);
  const liveF = useStore((s) => (s.liveMode.on ? s.liveMode.forecast?.data ?? null : null));
  const demo = useStore((s) => s.demo); const setDemo = useStore((s) => s.setDemo);
  const howTo = useStore((s) => s.howTo); const setHowTo = useStore((s) => s.setHowTo);
  const page = useStore((s) => s.page); const goHome = useStore((s) => s.goHome); const enterApp = useStore((s) => s.enterApp); const goTo = useStore((s) => s.goTo);
  const [theme, setTheme] = useState<Theme>(() => (loadPref("theme") === "dark" ? "dark" : "light"));
  const [size, setSize] = useState(() => Math.min(TEXT_SIZES.length - 1, Math.max(0, Math.round(Number(loadPref("textSize", "0"))) || 0)));
  useEffect(() => { applyDisplay(theme, size); savePref("theme", theme); savePref("textSize", String(size)); }, [theme, size]);
  return (
    <header className="header">
      <button className="brand" onClick={goHome} title={t("nav.home")}>
        <svg width="36" height="36" viewBox="0 0 32 32" aria-hidden><rect width="32" height="32" rx="6" fill="#fff" /><path d="M5 13c4-4 7 3 11-1s7 3 11-1M5 21c4-4 7 3 11-1s7 3 11-1" fill="none" stroke="#12355b" strokeWidth="2.6" /></svg>
        <span><b>PRITHVI AI</b><small>{t("app.subtitle")}</small></span>
      </button>
      <nav className="header-nav">
        <button className={page === "home" ? "on" : ""} aria-current={page === "home" ? "page" : undefined} onClick={goHome}><Icon name="home" size={15} />{t("nav.home")}</button>
        <button className={page === "app" ? "on" : ""} aria-current={page === "app" ? "page" : undefined} onClick={enterApp}><Icon name="map" size={15} />{t("tab.control")}</button>
        <button className={page === "report" ? "on" : ""} aria-current={page === "report" ? "page" : undefined} onClick={() => goTo("report")}><Icon name="send" size={15} />{t("nav.report")}</button>
        <button className={page === "desk" ? "on" : ""} aria-current={page === "desk" ? "page" : undefined} onClick={() => goTo("desk")}><Icon name="list" size={15} />{t("nav.desk")}</button>
        <button onClick={() => setHowTo(true)}><Icon name="help" size={15} />{t("nav.how")}</button>
      </nav>
      <div className="header-right">
        {liveF ? <span className="pill live" title={t("live.pillHint")}>{t("live.pill", { time: new Date(liveF.fetched_at_utc).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) })}</span>
          : <span className="pill warn" title={t("disclaimer")}>{t("pill.notForecast")}</span>}
        <button className="btn demo-btn" onClick={() => { enterApp(); setDemo(true); }}>{t("demo.start")}</button>
        <div className="seg display" role="group" aria-label={t("a11y.display")}>
          <button onClick={() => setSize(size - 1)} disabled={size === 0} aria-label={t("a11y.smaller")} title={t("a11y.smaller")}>A−</button>
          <button onClick={() => setSize(size + 1)} disabled={size === TEXT_SIZES.length - 1} aria-label={t("a11y.larger")} title={t("a11y.larger")}>A+</button>
          <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-pressed={theme === "dark"} title={t("a11y.darkHint")}>{t("a11y.dark")}</button>
        </div>
        <div className="seg lang">
          <button className={lang === "en" ? "on" : ""} aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
          <button className={lang === "te" ? "on" : ""} aria-pressed={lang === "te"} onClick={() => setLang("te")} lang="te">తెలుగు</button>
        </div>
      </div>
      {demo ? <DemoTour onClose={() => setDemo(false)} /> : null}
      {howTo ? <HowTo onClose={() => setHowTo(false)} /> : null}
    </header>
  );
}
