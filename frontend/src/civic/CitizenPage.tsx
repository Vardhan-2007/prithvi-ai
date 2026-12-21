import { useState } from "react";
import { useT } from "../components/i18n/i18n";
import { serviceConfigured } from "./api";
import { ReportForm } from "./ReportForm";
import { TrackPanel } from "./TrackPanel";
import { CommunityPanel } from "./CommunityPanel";
import { useQueue } from "./useQueue";

type Tab = "report" | "track" | "community";

export function CitizenPage() {
  const t = useT();
  const [tab, setTab] = useState<Tab>("report");
  const [ref, setRef] = useState("");
  const q = useQueue();
  const tabs: Tab[] = ["report", "track", "community"];
  return (
    <main className="civic" id="results" tabIndex={-1}>
      <div className="civic-inner">
        <h1>{t("cz.title")}</h1>
        <p className="lead">{t("cz.lead")}</p>
        <p className="notice">{t("cz.emergency")}</p>
        <p className="notice demo">{t("cz.demo")}</p>
        {!serviceConfigured() ? <p className="notice warn" role="status">{t("cz.notConnected")}</p> : null}
        {q.count > 0 ? (
          <p className="notice warn" role="status">{t("cz.queue.n", { n: q.count })}{" "}
            <button className="btn small" onClick={() => void q.send()} disabled={q.busy}>{q.busy ? t("cz.queue.sending") : t("cz.queue.send")}</button></p>
        ) : null}
        {q.last && q.last.sent.length > 0 ? <p className="notice" role="status">{t("cz.queue.sent", { n: q.last.sent.length })}</p> : null}
        {q.last && q.last.dropped.length > 0 ? <p className="alert" role="alert">{t("cz.queue.dropped", { n: q.last.dropped.length, why: q.last.dropped[0].message })}</p> : null}
        <div className="civic-tabs" role="tablist">
          {tabs.map((k) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t(`cz.tab.${k}`)}</button>)}
        </div>
        {tab === "report" ? <ReportForm onTrack={(r) => { setRef(r); setTab("track"); }} /> : null}
        {tab === "track" ? <TrackPanel initial={ref} /> : null}
        {tab === "community" ? <CommunityPanel /> : null}
      </div>
    </main>
  );
}
