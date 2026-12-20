import { useStore } from "../store";
import { useEffect, useState } from "react";
import { applyDisplay, loadPref, savePref, TEXT_SIZES, type Theme } from "./prefs";
import { useT } from "./i18n/i18n";
import { DemoTour } from "./DemoTour";

export function Header() {
  const t = useT();
  const lang = useStore((s) => s.lang); const setLang = useStore((s) => s.setLang);
  const liveF = useStore((s) => (s.liveMode.on ? s.liveMode.forecast?.data ?? null : null));
  const [demo, setDemo] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => (loadPref("theme") === "dark" ? "dark" : "light"));
  const [size, setSize] = useState(() => Math.min(TEXT_SIZES.length - 1, Math.max(0, Math.round(Number(loadPref("textSize", "0"))) || 0)));
  useEffect(() => { applyDisplay(theme, size); savePref("theme", theme); savePref("textSize", String(size)); }, [theme, size]);
  return (
    <header className="header">
      <div className="brand">
        <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden><rect width="32" height="32" rx="4" fill="#fff" /><path d="M5 13c4-4 7 3 11-1s7 3 11-1M5 21c4-4 7 3 11-1s7 3 11-1" fill="none" stroke="#12355b" strokeWidth="2.6" /></svg>
        <div><b>PRITHVI AI</b><span>{t("app.subtitle")}</span></div>
      </div>
      <div className="header-right">
        {liveF ? <span className="pill live" title={t("live.pillHint")}>{t("live.pill", { time: new Date(liveF.fetched_at_utc).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) })}</span>
          : <span className="pill warn" title={t("disclaimer")}>{t("pill.notForecast")}</span>}
        <button className="btn demo-btn" onClick={() => setDemo(true)}>{t("demo.start")}</button>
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
    </header>
  );
}
