import { useMemo } from "react";
import { useStore } from "../../store";
import { useT } from "../../components/i18n/i18n";
import { reportsAgainstModel } from "../../civic/linkage";
import { serviceConfigured } from "../../civic/api";

/** Resident reports beside the practice storm: counts only. Reports never change the scenario. */
export function ReportsCard() {
  const t = useT();
  const res = useStore((s) => s.result)!; const rep = useStore((s) => s.reports);
  const setView = useStore((s) => s.setView); const setLayers = useStore((s) => s.setLayers);
  const m = useMemo(() => reportsAgainstModel(res, rep.items), [res, rep.items]);
  return (
    <section className="card">
      <div className="card-kicker">{t("rm.title")}</div>
      {rep.status === "error" && rep.items.length === 0 ? <p className="muted small">{serviceConfigured() ? t("rm.error", { why: rep.error ?? "" }) : t("cz.notConnected")}</p> : null}
      {rep.status === "loading" && rep.items.length === 0 ? <p className="muted small">{t("dk.loading")}</p> : null}
      {rep.status === "ok" && m.total === 0 ? <p className="muted small">{t("rm.none")}</p> : null}
      {m.total > 0 ? (
        <>
          <p>{t("rm.counts", { n: m.total, v: m.verified, c: m.citizenOnly })}</p>
          <p>{t("rm.inFlagged", { k: m.inFlagged.total, v: m.inFlagged.verified, c: m.inFlagged.citizenOnly })}</p>
          <p>{t("rm.zones", { z: m.zonesWithReports, f: m.flaggedZonesWithReports, fl: m.flaggedZones })}</p>
          {m.demo > 0 ? <p className="muted small">{t("rm.demo", { n: m.demo })}</p> : null}
          <button className="btn small" onClick={() => { setLayers({ reports: true }); setView("map"); }}>{t("rm.show")}</button>
        </>
      ) : null}
      {rep.status === "error" && rep.items.length > 0 ? <p className="muted small">{t("rm.stale")}</p> : null}
      <p className="muted small">{t("rm.caveat")}</p>
    </section>
  );
}
