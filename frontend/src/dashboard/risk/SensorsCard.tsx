import { useStore } from "../../store";
import { useT } from "../../components/i18n/i18n";

/** Live drain sensors (IoT prototype): latest reading per sensor and whether it is blocking its inlet in the scenario. */
export function SensorsCard() {
  const t = useT();
  const { rows, thresholdCm, merge } = useStore((s) => s.sensors);
  const apiOnline = useStore((s) => s.apiOnline);
  const setSel = useStore((s) => s.setSelectedInlet);
  if (!apiOnline && !rows.length) return null;
  return (
    <section className="card">
      <div className="card-kicker">{t("sn.title")}<span className="tag sim">{t("sn.prototype")}</span></div>
      {rows.length ? rows.map((r) => (
        <div className="kv" key={r.sensor_id}>
          <span><button className="chip" onClick={() => setSel(r.inlet_id)}>{r.sensor_id} → {r.inlet_id}</button></span>
          <b style={{ color: r.blocked ? "#ef4444" : r.stale ? "#64748b" : "#22c55e" }}>
            {r.water_level_cm} cm · {r.blocked ? t("sn.blocked") : r.stale ? t("sn.stale") : t("sn.ok")}
            {r.blocked && merge.dismissed.includes(r.inlet_id) ? ` (${t("sn.userWins")})` : ""}
          </b>
        </div>
      )) : <p className="muted small">{t("sn.none")}</p>}
      <p className="fineprint">{t("sn.note", { cm: thresholdCm ?? 20 })}</p>
    </section>
  );
}
