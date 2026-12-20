import { useStore, type MainView } from "../store";
import { useT } from "./i18n/i18n";

const VIEWS: { id: MainView; k: string }[] = [{ id: "3d", k: "view.3d" }, { id: "map", k: "view.map" }, { id: "compare", k: "view.compare" }];

const clock = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;

/** The strip above the map: step 2, which view, which storm, and how far into it the playback is. */
export function StageBar() {
  const t = useT();
  const view = useStore((s) => s.view); const setView = useStore((s) => s.setView);
  const name = useStore((s) => s.scenario.name);
  const time = useStore((s) => s.live?.t ?? 0);
  return (
    <div className="stagebar">
      <span className="step-no">2</span>
      <h2>{t("nav.step2")}</h2>
      <nav className="views seg">
        {VIEWS.map((v) => <button key={v.id} className={view === v.id ? "on" : ""} aria-pressed={view === v.id} onClick={() => setView(v.id)}>{t(v.k)}</button>)}
      </nav>
      <span className="stage-scn" title={name}>{name || t("hud.custom")}</span>
      <span className="stage-clock">{t("stage.clock", { t: clock(time) })}</span>
    </div>
  );
}
