import { useStore, type MainView } from "../store";
import { useEffect, useState } from "react";
import { applyDisplay, loadPref, savePref, TEXT_SIZES, type Theme } from "./prefs";
import { useT } from "./i18n/i18n";
import { DemoTour } from "./DemoTour";

export function Header() {
  const t = useT();
  const view = useStore((s) => s.view); const setView = useStore((s) => s.setView);
  const lang = useStore((s) => s.lang); const setLang = useStore((s) => s.setLang);
  const api = useStore((s) => s.apiOnline);
  const liveF = useStore((s) => (s.liveMode.on ? s.liveMode.forecast?.data ?? null : null));
  const [demo, setDemo] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => (loadPref("theme") === "light" ? "light" : "dark"));
  const [size, setSize] = useState(() => Math.min(TEXT_SIZES.length - 1, Math.max(0, Math.round(Number(loadPref("textSize", "0"))) || 0)));
  useEffect(() => { applyDisplay(theme, size); savePref("theme", theme); savePref("textSize", String(size)); }, [theme, size]);
  const views: { id: MainView; k: string }[] = [{ id: "3d", k: "view.3d" }, { id: "map", k: "view.map" }, { id: "compare", k: "view.compare" }];
  return (
    <header className="header">
      <div className="brand">
        <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden><circle cx="16" cy="16" r="14" fill="#0b1220" stroke="#3b82f6" strokeWidth="2" /><path d="M6 19c4-5 6 3 10-2s6 3 10-2" fill="none" stroke="#38bdf8" strokeWidth="2.5" /></svg>
        <div><b>PRITHVI AI</b><span>{t("app.subtitle")}</span></div>
      </div>
      <nav className="views">{views.map((v) => <button key={v.id} className={view === v.id ? "on" : ""} onClick={() => setView(v.id)}>{t(v.k)}</button>)}</nav>
      <div className="header-right">
        <button className="btn demo-btn" onClick={() => setDemo(true)}>{t("demo.start")}</button>
        {liveF ? <span className="pill live" title={t("live.pillHint")}>{t("live.pill", { time: new Date(liveF.fetched_at_utc).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) })}</span>
          : <span className="pill warn" title={t("disclaimer")}>{t("pill.notForecast")}</span>}
        <span className={"pill " + (api ? "ok" : "")} title={t("api.hint")}>{api ? t("api.online") : t("api.local")}</span>
        <div className="seg display" role="group" aria-label={t("a11y.display")}>
          <button onClick={() => setSize(size - 1)} disabled={size === 0} aria-label={t("a11y.smaller")} title={t("a11y.smaller")}>A−</button>
          <button onClick={() => setSize(size + 1)} disabled={size === TEXT_SIZES.length - 1} aria-label={t("a11y.larger")} title={t("a11y.larger")}>A+</button>
          <button onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-pressed={theme === "light"} title={t("a11y.lightHint")}>{t("a11y.light")}</button>
        </div>
        <div className="seg lang">
          <button className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>EN</button>
          <button className={lang === "te" ? "on" : ""} onClick={() => setLang("te")}>తె</button>
        </div>
      </div>
      {demo ? <DemoTour onClose={() => setDemo(false)} /> : null}
    </header>
  );
}
