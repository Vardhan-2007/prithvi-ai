import { useMemo, useState } from "react";
import { useStore } from "../../store";
import { useT } from "../../components/i18n/i18n";
import { DEFAULT_COSTS, formatInr, type Costs } from "../../scenarios/engine/budget";
import { against, clearOrder, isDoNothing, MAX_PACKAGES, packageCost, packageScenario, runKey, type Package } from "../../scenarios/engine/interventions";
import { useRuns } from "./interventionRuns";

const fmt = (v: number, d = 1) => v.toFixed(d);
const delta = (v: number, d = 1) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}`;

export function InterventionCard() {
  const t = useT();
  const ds = useStore((s) => s.ds)!; const sc = useStore((s) => s.scenario); const apply = useStore((s) => s.applyScenario);
  const [costs, setCosts] = useState<Costs>(DEFAULT_COSTS);
  const order = useMemo(() => clearOrder(ds, sc, costs), [ds, sc, costs]);
  const [pkgs, setPkgs] = useState<Package[]>(() => [{ id: "A", drains: 5, pumps: false }, { id: "B", drains: 0, pumps: true }, { id: "C", drains: 10, pumps: true }]);
  const progress = useRuns((r) => r.progress); const done = useRuns((r) => r.done); const err = useRuns((r) => r.error);
  const start = useRuns((r) => r.start); const cancel = useRuns((r) => r.cancel);

  const maxDrains = order.length;
  const clamp = (p: Package): Package => ({ ...p, drains: Math.min(p.drains, maxDrains), pumps: p.pumps && !sc.pumps });
  const active = pkgs.map(clamp).filter((p) => !isDoNothing(p));
  const key = runKey(sc, active, costs, order);
  const stale = done !== null && done.key !== key;
  const running = progress !== null;

  const go = () => void start(ds, sc, order, active, costs, key);
  const overall = progress ? Object.values(progress).reduce((a, b) => a + b, 0) / Object.keys(progress).length : 0;

  const label = (p: Package) => [p.drains > 0 ? t("iv.clearN", { n: p.drains }) : "", p.pumps ? t("iv.pumpsOut") : ""].filter(Boolean).join(" + ");
  const upd = (i: number, patch: Partial<Package>) => setPkgs(pkgs.map((p, k) => (k === i ? { ...p, ...patch } : p)));

  return (
    <section className="card iv">
      <div className="card-kicker">{t("iv.title")}</div>
      <p className="muted small">{t("iv.intro")}</p>
      {maxDrains === 0 && sc.pumps ? <p className="hint">{t("iv.nothingToDo")}</p> : null}

      <div className="iv-pkgs">
        {pkgs.slice(0, MAX_PACKAGES).map((p, i) => (
          <fieldset key={p.id} className="iv-pkg">
            <legend>{t("iv.package", { id: p.id })}</legend>
            <label className="field">{t("iv.drains", { n: Math.min(p.drains, maxDrains), max: maxDrains })}
              <input type="range" min={0} max={Math.max(0, maxDrains)} value={Math.min(p.drains, maxDrains)} disabled={maxDrains === 0 || running} onChange={(e) => upd(i, { drains: Number(e.target.value) })} />
            </label>
            <label className="check"><input type="checkbox" checked={p.pumps && !sc.pumps} disabled={sc.pumps || running} onChange={(e) => upd(i, { pumps: e.target.checked })} />{sc.pumps ? t("iv.pumpsAlready") : t("iv.pumps")}</label>
            <p className="muted small">{isDoNothing(clamp(p)) ? t("iv.noAction") : `${label(clamp(p))} · ${formatInr(packageCost(sc, order, clamp(p), costs))}`}</p>
          </fieldset>
        ))}
      </div>
      <div className="money-costs">
        <label>{t("mo.costClear")}<input type="number" min={0} step={1000} value={costs.clearInr} onChange={(e) => setCosts({ ...costs, clearInr: Math.max(1, Number(e.target.value) || 1) })} /></label>
        <label>{t("mo.costPump")}<input type="number" min={0} step={1000} value={costs.pumpInr} onChange={(e) => setCosts({ ...costs, pumpInr: Math.max(1, Number(e.target.value) || 1) })} /></label>
      </div>
      <div className="row">
        <button className="btn primary" onClick={go} disabled={running || active.length === 0}>{running ? t("iv.running", { p: Math.round(overall * 100) }) : t("iv.run", { n: active.length + 1 })}</button>
        {running ? <button className="btn" onClick={cancel}>{t("iv.cancel")}</button> : null}
      </div>
      {running ? <progress max={1} value={overall} aria-label={t("iv.running", { p: Math.round(overall * 100) })} /> : null}
      <p className="muted small">{t("iv.time")}</p>
      {err ? <p className="alert" role="alert">{t("iv.failed", { why: err })}</p> : null}
      {stale ? <p className="hint warn-text" role="status">{t("iv.stale")}</p> : null}

      {done && done.pkgs.length > 0 ? (
        <div className={stale ? "iv-results stale" : "iv-results"}>
          <p className="small">{t("iv.same")}</p>
          <table className="cmp-table">
            <thead><tr><th scope="col" /><th scope="col">{t("iv.none")}</th>{done.pkgs.map(({ pkg }) => <th key={pkg.id} scope="col">{t("iv.package", { id: pkg.id })}<br /><span className="small muted">{label(pkg)}</span></th>)}</tr></thead>
            <tbody>
              <Row k={t("iv.cost")} base={formatInr(0)} cells={done.pkgs.map((p) => formatInr(p.out.cost))} />
              <Row k={t("ab.m.flagged")} base={String(done.base.metrics.flagged)} cells={done.pkgs.map((p) => `${p.out.metrics.flagged} (${delta(p.out.metrics.flagged - done.base.metrics.flagged, 0)})`)} />
              <Row k={t("iv.area")} base={fmt(done.base.facts.areaHa, 2)} cells={done.pkgs.map((p) => `${fmt(p.out.facts.areaHa, 2)} (${delta(p.out.facts.areaHa - done.base.facts.areaHa, 2)})`)} />
              <Row k={t("iv.deepest")} base={fmt(done.base.facts.maxDepthM, 2)} cells={done.pkgs.map((p) => fmt(p.out.facts.maxDepthM, 2))} />
              <Row k={t("ab.m.mean")} base={fmt(done.base.metrics.meanIndex)} cells={done.pkgs.map((p) => fmt(p.out.metrics.meanIndex))} />
              <Row k={t("ab.m.open", { n: done.base.metrics.totalDrains })} base={String(done.base.metrics.openDrains)} cells={done.pkgs.map((p) => String(p.out.metrics.openDrains))} />
              <Row k={t("ab.m.road")} base={fmt(done.base.metrics.roadKm)} cells={done.pkgs.map((p) => fmt(p.out.metrics.roadKm))} />
              <Row k={t("ab.m.fac")} base={String(done.base.metrics.facilities)} cells={done.pkgs.map((p) => String(p.out.metrics.facilities))} />
              <Row k={t("iv.quick")} base="–" cells={done.pkgs.map((p) => String(p.out.quickFlagged))} />
              <Row k={t("iv.perLakh")} base="–" cells={done.pkgs.map((p) => { const r = against(done.base, p.out); return r.worse ? t("iv.worse") : r.perLakh === null ? "–" : fmt(r.perLakh, 1); })} />
            </tbody>
          </table>
          <div className="civic-actions">
            {done.pkgs.map(({ pkg }) => <button key={pkg.id} className="btn small" disabled={stale} onClick={() => apply({ ...packageScenario(sc, order, pkg), name: `${sc.name} + ${t("iv.package", { id: pkg.id })}` })}>{t("iv.apply", { id: pkg.id })}</button>)}
          </div>
          <p className="fineprint">{t("iv.fine")}</p>
        </div>
      ) : null}
    </section>
  );
}

function Row({ k, base, cells }: { k: string; base: string; cells: string[] }) {
  return <tr><th scope="row">{k}</th><td>{base}</td>{cells.map((c, i) => <td key={i}><b>{c}</b></td>)}</tr>;
}
