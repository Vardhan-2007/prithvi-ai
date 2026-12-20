// Step-by-step instructions, opened from the header or the home page.
import { useEffect, useRef } from "react";
import { useStore } from "../store";
import { useT } from "./i18n/i18n";
import { Icon, type IconName } from "./Icons";

const STEPS: IconName[] = ["home", "rain", "play", "alert", "map", "drain", "send", "check"];

export function HowTo({ onClose }: { onClose: () => void }) {
  const t = useT();
  const enter = useStore((s) => s.enterApp);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="howto-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="howto" role="dialog" aria-modal="true" aria-labelledby="howto-h">
        <div className="howto-head">
          <h2 id="howto-h">{t("how.title")}</h2>
          <button ref={close} className="btn" onClick={onClose}>{t("br.close")}</button>
        </div>
        <ol>
          {STEPS.map((icon, i) => (
            <li key={i}>
              <span className="howto-no">{i + 1}</span>
              <span className="howto-ic"><Icon name={icon} size={20} /></span>
              <span><b>{t(`how.${i + 1}`)}</b><small>{t(`how.${i + 1}p`)}</small></span>
            </li>
          ))}
        </ol>
        <p className="howto-note">{t("home.honest")}</p>
        <button className="btn primary big" onClick={() => { enter(); onClose(); }}>{t("home.open")} <Icon name="arrow" /></button>
      </div>
    </div>
  );
}
