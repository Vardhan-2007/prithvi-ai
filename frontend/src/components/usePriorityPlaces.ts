// The same ranked places the Control Room lists, so the answer bar, the numbered pins and the list always agree.
import { useMemo } from "react";
import { useStore } from "../store";
import { useT } from "./i18n/i18n";
import { useBrief } from "../dashboard/risk/BriefSheet";
import { actionPlaces } from "../scenarios/engine/actions";
import { groupByLabel, placeLabel } from "../scenarios/engine/places";

/** `places` holds one entry per name, best-ranked first: several squares on one street become one entry with a count. */
export function usePriorityPlaces() {
  const t = useT();
  const ds = useStore((s) => s.ds)!;
  const brief = useBrief(ds.zones.zones.length);
  const near = t("place.near");
  return useMemo(() => {
    const places = brief ? groupByLabel(actionPlaces(brief).places.map((p) => ({ zoneId: p.zoneId, label: placeLabel(ds, p.zoneId, near) }))) : [];
    return { brief, places };
  }, [brief, ds, near]);
}
