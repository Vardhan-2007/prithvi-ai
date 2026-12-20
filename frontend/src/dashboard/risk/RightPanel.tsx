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

// five sections; the ones with more than one screen show a second row of buttons
const GROUPS: { k: string; tabs: RightTab[] }[] = [
  { k: "tab.control", tabs: ["control"] },
  { k: "nav.areas", tabs: ["overview", "priority", "zone"] },
  { k: "tab.drains", tabs: ["drains", "routes"] },
  { k: "tab.replay", tabs: ["replay"] },
  { k: "nav.help", tabs: ["assistant", "data"] },
];

export function RightPanel() {
  const t = useT();
  const tab = useStore((s) => s.tab); const setTab = useStore((s) => s.setTab);
  const group = GROUPS.find((g) => g.tabs.includes(tab)) ?? GROUPS[0];
  return (
    <aside className="panel right">
      <div className="step-head"><span className="step-no">3</span><h2>{t("nav.step3")}</h2></div>
      <div className="navtabs" role="tablist">
        {GROUPS.map((g) => <button key={g.k} role="tab" aria-selected={g === group} className={g === group ? "on" : ""} onClick={() => { if (g !== group) setTab(g.tabs[0]); }}>{t(g.k)}</button>)}
      </div>
      {group.tabs.length > 1 ? (
        <div className="subtabs">
          {group.tabs.map((id) => <button key={id} aria-pressed={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{t(`tab.${id}`)}</button>)}
        </div>
      ) : null}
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
