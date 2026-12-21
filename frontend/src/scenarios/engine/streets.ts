// The main named streets of the pilot, with one spot each to write the name. Used by the home-page map and the 3D view.
import type { Dataset, Road } from "./types";

export interface StreetLabel { name: string; x: number; y: number; angle: number }

const length = (pts: Road["pts"]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

/** Point half way along a polyline and the direction of travel there (radians, x east, y north). */
function midway(pts: Road["pts"]) {
  let left = length(pts) / 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], d = Math.hypot(bx - ax, by - ay);
    if (d > 0 && left <= d) return { x: ax + ((bx - ax) * left) / d, y: ay + ((by - ay) * left) / d, angle: Math.atan2(by - ay, bx - ax) };
    left -= d;
  }
  return { x: pts[0][0], y: pts[0][1], angle: 0 };
}

/** Up to `n` streets, longest first, skipping a name whose spot would sit within `gapM` of one already chosen. */
export function mainStreets(ds: Pick<Dataset, "roads">, n = 7, gapM = 140): StreetLabel[] {
  const byName = new Map<string, { total: number; longest: Road["pts"]; len: number }>();
  for (const r of ds.roads) {
    if (!r.name || r.pts.length < 2) continue;
    const len = length(r.pts);
    const e = byName.get(r.name);
    if (!e) byName.set(r.name, { total: len, longest: r.pts, len });
    else { e.total += len; if (len > e.len) { e.len = len; e.longest = r.pts; } }
  }
  const out: StreetLabel[] = [];
  for (const [name, e] of [...byName].sort((a, b) => b[1].total - a[1].total)) {
    const spot = { name, ...midway(e.longest) };
    if (out.every((o) => Math.hypot(o.x - spot.x, o.y - spot.y) >= gapM)) out.push(spot);
    if (out.length >= n) break;
  }
  return out;
}
