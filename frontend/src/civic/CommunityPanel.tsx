import { useEffect, useState } from "react";
import { useT } from "../components/i18n/i18n";
import { useStore } from "../store";
import { AreaMap } from "../components/AreaMap";
import { civic } from "./api";
import { ago, DemoTag, LabelChip, StatusChip } from "./bits";
import type { CommunityReport } from "./types";

export function CommunityPanel() {
  const t = useT();
  const ds = useStore((s) => s.ds)!; const res = useStore((s) => s.result)!;
  const [rows, setRows] = useState<CommunityReport[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { civic.community().then((r) => setRows(r.reports)).catch(() => setErr(t("tk.offline"))); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="civic-card">
      <h2>{t("cm.title")}</h2>
      <p className="hint">{t("cm.note")}</p>
      {err ? <p className="alert" role="alert">{err}</p> : null}
      {rows === null && !err ? <p className="muted">{t("dk.loading")}</p> : null}
      {rows && rows.length === 0 ? <p className="muted">{t("cm.none")}</p> : null}
      {rows && rows.length > 0 ? (
        <>
          <AreaMap ds={ds} result={res} plain title={t("cm.mapLabel")} marks={rows.slice(0, 40).map((r, i) => ({ zoneId: r.zone_id, label: `${i + 1}. ${t(`kind.${r.kind}`)}` }))} />
          <ol className="report-list">
            {rows.map((r, i) => (
              <li key={i}>
                <span className="rank">{i + 1}</span>
                <span className="grow"><b>{t(`kind.${r.kind}`)}</b> · {t(`depth.${r.depth_class}`)} <span className="muted">· {ago(r.created_at, t)}</span><br />
                  <StatusChip status={r.status} /> <LabelChip label={r.data_status} /> {r.is_synthetic ? <DemoTag /> : null}</span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </section>
  );
}
