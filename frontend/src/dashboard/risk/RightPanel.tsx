import { useStore, type RightTab } from "../../store";
import { useT } from "../../components/i18n/i18n";
import { ControlTab } from "../control/ControlTab";
import { OverviewTab } from "./OverviewTab";
import { ZoneTab } from "./ZoneTab";
import { PriorityTab } from "./PriorityTab";
import { DrainsTab } from "./DrainsTab";
import { RoutesTab } from "./RoutesTab";
import { ReplayTab } from "./ReplayTab";
import { AssistantTab } from "../assistant/AssistantTab";
import { DataTab } from "../provenance/DataTab";

const TABS: { id: RightTab; k: string }[] = [
  { id: "control", k: "tab.control" }, { id: "overview", k: "tab.overview" }, { id: "zone", k: "tab.zone" }, { id: "priority", k: "tab.priority" }, { id: "drains", k: "tab.drains" },
  { id: "routes", k: "tab.routes" }, { id: "replay", k: "tab.replay" }, { id: "assistant", k: "tab.assistant" }, { id: "data", k: "tab.data" },
];

export function RightPanel() {
  const t = useT();
  const tab = useStore((s) => s.tab); const setTab = useStore((s) => s.setTab);
  return (
    <aside className="panel right">
      <div className="tabs" role="tablist">
        {TABS.map((x) => <button key={x.id} role="tab" aria-selected={tab === x.id} className={tab === x.id ? "on" : ""} onClick={() => setTab(x.id)}>{t(x.k)}</button>)}
      </div>
      <div className="tab-body" id="results" tabIndex={-1}>
        {tab === "control" && <ControlTab />}
        {tab === "overview" && <OverviewTab />}
        {tab === "zone" && <ZoneTab />}
        {tab === "priority" && <PriorityTab />}
        {tab === "drains" && <DrainsTab />}
        {tab === "routes" && <RoutesTab />}
        {tab === "replay" && <ReplayTab />}
        {tab === "assistant" && <AssistantTab />}
        {tab === "data" && <DataTab />}
      </div>
    </aside>
  );
}
