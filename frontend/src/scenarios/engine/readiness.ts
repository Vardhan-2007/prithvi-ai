// Readiness stage for municipal officers: a PLANNING RULE OF THIS PROTOTYPE, not an IMD or district warning.
//
// The rain classes are IMD's 24-hour rainfall classes (mm): heavy 64.5-115.5, very heavy 115.6-204.4,
// extremely heavy 204.5 or more. The stage built on top of them is our own simple, visible rule:
//   extremely heavy -> emergency footing
//   very heavy      -> deploy teams
//   heavy           -> get ready
//   anything less   -> get ready if a place is flagged for certain ("sure"), otherwise routine
import type { Scenario } from "./types";

export type RainClass = "none" | "veryLight" | "light" | "moderate" | "heavy" | "veryHeavy" | "extreme";
export type Stage = "routine" | "ready" | "deploy" | "emergency";

/** The most rain in any 24 hours of the scenario, because the IMD classes are per 24 hours. */
export function max24hMm(sc: Scenario): number {
  const s = sc.storm;
  if (!s || s.mm.length * s.stepH <= 24) return sc.rainfallMm;
  const n = Math.max(1, Math.round(24 / s.stepH));
  let sum = 0, best = 0;
  for (let i = 0; i < s.mm.length; i++) {
    sum += s.mm[i];
    if (i >= n) sum -= s.mm[i - n];
    best = Math.max(best, sum);
  }
  return Math.round(best * 10) / 10;
}

export function rainClass(mm: number): RainClass {
  const v = Math.round(mm * 10) / 10;   // IMD gives the limits to one decimal
  if (v < 0.1) return "none";
  if (v < 2.5) return "veryLight";
  if (v < 15.6) return "light";
  if (v < 64.5) return "moderate";
  if (v < 115.6) return "heavy";
  if (v < 204.5) return "veryHeavy";
  return "extreme";
}

export function stageFor(cls: RainClass, sureCount: number): Stage {
  if (cls === "extreme") return "emergency";
  if (cls === "veryHeavy") return "deploy";
  if (cls === "heavy") return "ready";
  return sureCount > 0 ? "ready" : "routine";
}

const IST_OFFSET_MS = 5.5 * 3600_000;

/** "2026-12-20T19:55:00+05:30": local Indian time with its offset. */
export function isoIst(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 19) + "+05:30";
}

/** A file reference for a printed brief or draft alert, from the Indian date and time it was made. */
export function refNumber(d: Date): string {
  const s = isoIst(d);
  return `PRV/KKD/FLOOD/${s.slice(0, 10).replaceAll("-", "")}-${s.slice(11, 19).replaceAll(":", "")}`;
}
