import { useMemo } from "react";
import { useStore } from "../../store";
import { useT } from "../../components/i18n/i18n";
import { compareRuns, type ParamChange } from "../../scenarios/engine/compare";
import type { Band } from "../../scenarios/engine/types";

const BANDS: Band[] = ["lower", "moderate", "higher", "highest"];

/** Scenario A (saved) against Scenario B (the run on screen): what changed, and what the model says about it. */
export function ABCompare() {
  const t = useT();
  const ds = useStore((s) => s.ds)!; const res = useStore((s) => s.result)!; const saved = useStore((s) => s.saved);
  const saveRun = useStore((s) => s.saveRun); const clearSaved = useStore((s) => s.clearSaved);
  const out = useMemo(() => (saved ? compareRuns(ds, saved.result, res) : null), [ds, saved, res]);
  const val = (c: ParamChange, v: string) => (c.key === "pumps" ? t(`ab.${v}`) : c.key === "storm" ? (v === "triangle" ? t("ab.shape.triangle") : t("ab.shape.steps", { n: v.split(":")[1] })) : v);
  const row = (k: string, a: number, b: number, d = 1): [string, string, string, string] => [k, a.toFixed(d), b.toFixed(d), `${b - a >= 0 ? "+" : ""}${(b - a).toFixed(d)}`];

  return (
    <section className="ab" aria-label={t("ab.title")}>
      <h3>{t("ab.title")}</h3>
      <p className="muted small">{t("ab.intro")}</p>
      <div className="row">
        <button className="btn primary" onClick={saveRun} disabled={res.stage !== "final"}>{t("ab.save")}</button>
        {saved ? <button className="btn" onClick={clearSaved}>{t("ab.clear")}</button> : null}
      </div>
      {res.stage !== "final" ? <p className="hint" role="status">{t("ab.waitSave")}</p> : null}
      {!saved ? <p className="muted small">{t("ab.none")}</p> : null}
      {saved && out && !out.ok ? <p className="hint" role="status">{t("ab.waitB")}</p> : null}
      {saved && out && out.ok ? (
        <>
          <div className="small"><b>A</b> · {saved.result.scenario.name}<br /><b>B</b> · {res.scenario.name}</div>
          <div className="card-kicker mt">{t("ab.changed")}</div>
          {out.changes.length === 0 ? <p className="muted small">{t("ab.same")}</p> : (
            <ul className="why">{out.changes.map((c) => (
              <li key={c.key}>{t(`ab.p.${c.key}`)}: <b>{val(c, c.a)}</b> → <b>{val(c, c.b)}</b> <span className="tag">{t(`ab.g.${c.group}`)}</span></li>
            ))}</ul>
          )}
          {out.attribution !== "identical" ? <p className={`hint ${out.attribution === "conditions" ? "warn-text" : ""}`} role="status">{t(out.attribution === "conditions" ? "ab.conditions" : "ab.onlyInterventions")}</p> : null}
          <table className="cmp-table">
            <thead><tr><th /><th>A</th><th>B</th><th>{t("ab.col.change")}</th></tr></thead>
            <tbody>
              {[row(t("ab.m.mean"), out.a.meanIndex, out.b.meanIndex),
                row(t("ab.m.flagged"), out.a.flagged, out.b.flagged, 0),
                ...BANDS.map((b) => row(t(`band.${b}`), out.a.bands[b], out.b.bands[b], 0)),
                row(t("ab.m.open", { n: out.a.totalDrains }), out.a.openDrains, out.b.openDrains, 0),
                row(t("ab.m.road"), out.a.roadKm, out.b.roadKm),
                row(t("ab.m.fac"), out.a.facilities, out.b.facilities, 0)].map(([k, a, b, d]) => <tr key={k}><td>{k}</td><td>{a}</td><td><b>{b}</b></td><td>{d}</td></tr>)}
            </tbody>
          </table>
          <p className="fineprint">{t("ab.fine")}</p>
        </>
      ) : null}
    </section>
  );
}
