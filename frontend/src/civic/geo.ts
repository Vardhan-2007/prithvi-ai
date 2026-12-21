// Map points <-> latitude/longitude for the pilot area. Same formula as the dataset's own origin + metres-per-degree.
import type { Dataset } from "../scenarios/engine/types";

type M = Pick<Dataset, "meta">;

export function xyToLatLon(ds: M, x: number, y: number): { lat: number; lon: number } {
  const m = ds.meta;
  return { lat: round6(m.origin.lat + y / m.m_per_deg.lat), lon: round6(m.origin.lon + x / m.m_per_deg.lon) };
}
export function latLonToXy(ds: M, lat: number, lon: number): { x: number; y: number } {
  const m = ds.meta;
  return { x: (lon - m.origin.lon) * m.m_per_deg.lon, y: (lat - m.origin.lat) * m.m_per_deg.lat };
}
export function insidePilot(ds: M, x: number, y: number): boolean {
  const [W, H] = ds.meta.size_m;
  return x >= 0 && x < W && y >= 0 && y < H;
}
const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** The id of the 100 m square holding a point (matches the server's `zone_of`). */
export function zoneIdAt(ds: Pick<Dataset, "meta" | "zones">, x: number, y: number): string | null {
  if (!insidePilot(ds, x, y)) return null;
  const s = ds.zones.size_m;
  return `zone_${String(Math.floor(y / s) * ds.zones.nx + Math.floor(x / s)).padStart(3, "0")}`;
}

/** The named street closest to a point, with the distance in metres (null when no named street is within `maxM`). */
export function nearestStreet(ds: Pick<Dataset, "roads">, x: number, y: number, maxM = 250): { name: string; distM: number } | null {
  let best: { name: string; distM: number } | null = null;
  for (const r of ds.roads) {
    if (!r.name) continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, ay] = r.pts[i], [bx, by] = r.pts[i + 1];
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      const u = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
      const d = Math.hypot(x - (ax + u * dx), y - (ay + u * dy));
      if (d <= maxM && (!best || d < best.distM)) best = { name: r.name, distM: Math.round(d) };
    }
  }
  return best;
}
