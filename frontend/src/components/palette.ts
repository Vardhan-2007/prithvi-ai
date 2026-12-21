// Colours used on the maps and charts, in one place. They follow standard cartographic schemes that stay readable
// for colour-blind viewers: yellow to red for risk, light to dark blue for water, blue and red for change.
import type { Level } from "../scenarios/engine/drains";

export const NAVY = "#12355b";

/** Water depth in classes, shallowest first. `from` is the depth in metres where the class starts. */
export const WATER_CLASSES = [
  { from: 0, color: "#9ecae1", label: "≤0.3 m" },
  { from: 0.3, color: "#4a97c9", label: "0.3–0.6 m" },
  { from: 0.6, color: "#2171b5", label: "0.6–1.0 m" },
  { from: 1.0, color: "#08306b", label: ">1.0 m" },
];

export const CHANGE = { up: "#b2182b", down: "#2166ac", none: "#f2f2ef" };

export const DRAIN_LEVEL: Record<Level, string> = { high: "#e8731c", medium: "#fbbd4a", low: NAVY };
export const DRAIN = { blocked: "#b3261e", cleared: "#1b7f4b" };

export const FACILITY = { health: "#b3261e", emergency: "#e8731c", shelter: "#1b7f4b", other: "#6b6b66" };

export const hexNumber = (hex: string) => parseInt(hex.slice(1), 16);
