// The facts sent to the server for the AI draft note (backend/services/briefing.py). Numbers and ids only:
// the server looks up the names itself and accepts no free text.
import type { BriefItem } from "./brief";
import type { Stage } from "./readiness";

export const AI_PLACES = 5;

export interface BriefingPlace {
  zone_id: string; certainty: "sure" | "maybe"; index: number;
  blocked_inlets: string[]; pump: "placed" | "consider" | null; facility_ids: string[];
}
export interface BriefingBody {
  stage: Stage; rain_mm: number; duration_h: number; blockage_pct: number;
  sure: number; maybe: number; drains_to_clear: number; pump_jobs: number; places: BriefingPlace[];
}

export function briefingBody(x: {
  stage: Stage; rainMm: number; durationH: number; blockageFrac: number;
  sure: number; maybe: number; drains: number; pumps: number; places: BriefItem[];
}): BriefingBody {
  return {
    stage: x.stage,
    rain_mm: Math.round(x.rainMm * 10) / 10,
    duration_h: x.durationH,
    blockage_pct: Math.round(x.blockageFrac * 100),
    sure: x.sure, maybe: x.maybe, drains_to_clear: x.drains, pump_jobs: x.pumps,
    places: x.places.slice(0, AI_PLACES).map((p) => ({
      zone_id: p.zoneId,
      certainty: p.certainty === "sure" ? "sure" : "maybe",
      index: p.index,
      blocked_inlets: p.actions.flatMap((a) => (a.kind === "clear" ? a.inlets : [])).slice(0, 3),
      pump: p.actions.some((a) => a.kind === "pump") ? "placed" : p.actions.some((a) => a.kind === "prepump") ? "consider" : null,
      facility_ids: p.actions.some((a) => a.kind === "access") ? p.facilities.slice(0, 5).map((f) => f.id) : [],
    })),
  };
}
