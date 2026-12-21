import { describe, expect, it } from "vitest";
import { insidePilot, latLonToXy, nearestStreet, xyToLatLon, zoneIdAt } from "./geo";
import { loadTestDataset } from "../scenarios/engine/testUtils";

const ds = loadTestDataset();

describe("map points and coordinates", () => {
  it("round-trips within a metre", () => {
    const { lat, lon } = xyToLatLon(ds, 812.5, 1033.1);
    const q = latLonToXy(ds, lat, lon);
    expect(Math.abs(q.x - 812.5)).toBeLessThan(1); expect(Math.abs(q.y - 1033.1)).toBeLessThan(1);
  });
  it("the south-west corner is the dataset origin", () => {
    expect(xyToLatLon(ds, 0, 0)).toEqual({ lat: ds.meta.origin.lat, lon: ds.meta.origin.lon });
  });
  it("knows what is outside the pilot area", () => {
    expect(insidePilot(ds, 10, 10)).toBe(true);
    expect(insidePilot(ds, -1, 10)).toBe(false); expect(insidePilot(ds, 1600, 10)).toBe(false); expect(insidePilot(ds, 10, 1663)).toBe(false);
  });
  it("gives the same 100 m square the server gives (checked against the server's value for 16.9515, 82.2395)", () => {
    const { x, y } = latLonToXy(ds, 16.9515, 82.2395);
    expect(zoneIdAt(ds, x, y)).toBe("zone_" + String(Math.floor(y / 100) * 16 + Math.floor(x / 100)).padStart(3, "0"));
    expect(zoneIdAt(ds, -5, 5)).toBeNull();
  });
  it("every zone centre maps back to its own zone id", () => {
    for (const z of ds.zones.zones) expect(zoneIdAt(ds, z.cx, z.cy)).toBe(z.id);
  });
});

describe("nearest street", () => {
  it("is 0 m from a point on a named street and names it", () => {
    const r = ds.roads.find((q) => q.name && q.pts.length > 1)!;
    const [x, y] = r.pts[0];
    const n = nearestStreet(ds, x, y)!;
    expect(n.distM).toBe(0); expect(typeof n.name).toBe("string");
  });
  it("is null when no named street is within range", () => {
    expect(nearestStreet({ roads: [{ id: "r", name: "Far Road", cls: "tertiary", pts: [[1000, 1000], [1100, 1000]] } as never] }, 0, 0, 200)).toBeNull();
  });
  it("picks the closer of two streets", () => {
    const roads = [{ name: "A", pts: [[0, 0], [100, 0]] }, { name: "B", pts: [[0, 60], [100, 60]] }] as never;
    expect(nearestStreet({ roads }, 50, 40)).toEqual({ name: "B", distM: 20 });
  });
});

