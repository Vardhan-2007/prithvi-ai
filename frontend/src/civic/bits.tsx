import { useT } from "../components/i18n/i18n";
import type { DataLabel, Status } from "./types";

export function StatusChip({ status }: { status: Status }) {
  const t = useT();
  return <span className={`chip st-${status}`}>{t(`st.${status}`)}</span>;
}
/** "citizen-reported" or "verified": never shown without one of them. */
export function LabelChip({ label }: { label: DataLabel }) {
  const t = useT();
  return <span className={`chip dl-${label}`}>{t(`dl.${label}`)}</span>;
}
export function DemoTag() {
  const t = useT();
  return <span className="chip demo-tag">{t("tag.demo")}</span>;
}

export function ago(iso: string, t: (k: string, p?: Record<string, number>) => string, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (min < 60) return t("cm.ago.m", { n: min });
  if (min < 48 * 60) return t("cm.ago.h", { n: Math.round(min / 60) });
  return t("cm.ago.d", { n: Math.round(min / 1440) });
}
