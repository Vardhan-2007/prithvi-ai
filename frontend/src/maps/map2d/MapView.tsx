import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl, { type GeoJSONSource, type Map as MLMap } from "maplibre-gl";
import { useStore } from "../../store";
import { useT } from "../../components/i18n/i18n";
import { xyToLonLat } from "../../scenarios/engine/dataset";
import { peakAtPlayhead } from "../twin3d/sim/simController";
import type { Dataset, ScenarioResult } from "../../scenarios/engine/types";
import type { FeatureCollection, Feature } from "geojson";
import { NavPad, type NavApi } from "../../components/NavPad";
import { drainStatics } from "../../scenarios/engine/drains";
import { reportPositions } from "../../civic/linkage";
import { ago } from "../../civic/bits";
import type { ExpressionSpecification } from "maplibre-gl";
import { CHANGE, DRAIN, DRAIN_LEVEL, FACILITY, NAVY, WATER_CLASSES } from "../../components/palette";

// risk score (0 to 100) and change against the baseline use different scales
const INDEX_FILL = ["interpolate", ["linear"], ["get", "v"], 0, "#eeeedd", 35, "#ffe9a3", 48, "#fbbd4a", 60, "#e8731c", 80, "#b3261e"];
const CHANGE_FILL = ["interpolate", ["linear"], ["get", "v"], -14, CHANGE.down, 0, CHANGE.none, 14, CHANGE.up];
type Mode = "baseline" | "scenario" | "delta";

function zonesGeo(ds: Dataset, res: ScenarioResult, base: ScenarioResult | null, mode: Mode): FeatureCollection {
  const zs = ds.zones.size_m;
  return {
    type: "FeatureCollection",
    features: ds.zones.zones.map((z, i) => {
      const x0 = z.ix * zs, y0 = z.iy * zs, x1 = Math.min(ds.meta.size_m[0], x0 + zs), y1 = Math.min(ds.meta.size_m[1], y0 + zs);
      const ring = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(([x, y]) => xyToLonLat(ds, x, y));
      const v = mode === "scenario" || !base ? res.zones[i].index : mode === "baseline" ? base.zones[i].index : res.zones[i].index - base.zones[i].index;
      return { type: "Feature", properties: { id: z.id, v, band: res.zones[i].band }, geometry: { type: "Polygon", coordinates: [ring] } } as Feature;
    }),
  };
}

function floodGeo(ds: Dataset): FeatureCollection {
  const { nx, ny, cell_m } = ds.grid; const pk = new Float32Array(nx * ny); peakAtPlayhead(pk);
  const feats: Feature[] = [];
  for (let k = 0; k < pk.length; k++) if (pk[k] >= 0.15) {
    const x0 = (k % nx) * cell_m, y0 = Math.floor(k / nx) * cell_m;
    const ring = [[x0, y0], [x0 + cell_m, y0], [x0 + cell_m, y0 + cell_m], [x0, y0 + cell_m], [x0, y0]].map(([x, y]) => xyToLonLat(ds, x, y));
    feats.push({ type: "Feature", properties: { d: pk[k] }, geometry: { type: "Polygon", coordinates: [ring] } });
  }
  return { type: "FeatureCollection", features: feats };
}

export function MapView() {
  const t = useT();
  const el = useRef<HTMLDivElement>(null); const map = useRef<MLMap | null>(null);
  const ds = useStore((s) => s.ds)!; const res = useStore((s) => s.result)!; const base = useStore((s) => s.baseline);
  const live = useStore((s) => s.live);
  const drainRisk = useStore((s) => s.layers.drainRisk); const selInlet = useStore((s) => s.selectedInletId);
  const [modeSel, setMode] = useState<Mode>("scenario"); const mode: Mode = base ? modeSel : "scenario"; const [ready, setReady] = useState(false);
  const [showFlood, setShowFlood] = useState(true);

  useEffect(() => {
    const [w, s, e, n] = ds.meta.bbox;
    const m = new maplibregl.Map({
      container: el.current!, bounds: [[w, s], [e, n]], fitBoundsOptions: { padding: 30 }, attributionControl: { compact: true },
      minZoom: 12.5, maxZoom: 19.5, maxPitch: 70, dragRotate: true, pitchWithRotate: true, touchPitch: true, keyboard: true,
      style: {
        version: 8,
        sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors" } },
        layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef0f0" } },
          { id: "osm", type: "raster", source: "osm", paint: { "raster-opacity": 0.8, "raster-saturation": -0.9 } }],
      },
    });
    map.current = m;
    if (import.meta.env.DEV) (window as unknown as { __map: MLMap }).__map = m; // dev-only debugging handle
    m.on("load", () => {
      const empty: FeatureCollection = { type: "FeatureCollection", features: [] };
      for (const id of ["zones", "flood", "roads", "drains", "facilities", "inlets", "buildings", "reports"]) m.addSource(id, { type: "geojson", data: empty });
      m.addLayer({ id: "zones-fill", type: "fill", source: "zones", paint: { "fill-color": INDEX_FILL as ExpressionSpecification, "fill-opacity": 0.6 } });
      m.addLayer({ id: "zones-line", type: "line", source: "zones", paint: { "line-color": "#5c5c58", "line-width": 0.6, "line-opacity": 0.5 } });
      m.addLayer({ id: "buildings-fill", type: "fill-extrusion", source: "buildings", paint: { "fill-extrusion-color": "#b9b7af", "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": 0, "fill-extrusion-opacity": 0.8 } });
      m.addLayer({ id: "flood-fill", type: "fill", source: "flood", paint: { "fill-color": ["step", ["get", "d"], WATER_CLASSES[0].color, ...WATER_CLASSES.slice(1).flatMap((c) => [c.from, c.color])] as unknown as ExpressionSpecification, "fill-opacity": 0.85 } });
      m.addLayer({ id: "roads-line", type: "line", source: "roads", paint: { "line-color": "#ffffff", "line-opacity": 0.9, "line-width": ["interpolate", ["linear"], ["zoom"], 14, 0.6, 18, 3] } });
      // MapLibre cannot vary a dash pattern by feature, so open and covered drains are two layers.
      for (const covered of [false, true]) m.addLayer({ id: covered ? "drains-covered" : "drains-line", type: "line", source: "drains", filter: ["==", ["get", "covered"], covered],
        paint: { "line-color": NAVY, "line-opacity": 0.85, "line-width": ["interpolate", ["linear"], ["zoom"], 14, 1.2, 18, 4], ...(covered ? { "line-dasharray": [2, 2] } : {}) } });
      m.addLayer({ id: "inlets-c", type: "circle", source: "inlets", paint: { "circle-radius": ["case", ["get", "sel"], 9, 4], "circle-color": ["case", ["!", ["get", "open"]], DRAIN.blocked, ["==", ["get", "lvl"], "high"], DRAIN_LEVEL.high, ["==", ["get", "lvl"], "medium"], DRAIN_LEVEL.medium, NAVY], "circle-stroke-color": ["case", ["get", "sel"], "#171717", "#ffffff"], "circle-stroke-width": ["case", ["get", "sel"], 3, 1] } });
      m.addLayer({ id: "fac-c", type: "circle", source: "facilities", paint: { "circle-radius": 6, "circle-color": ["match", ["get", "cat"], "health", FACILITY.health, "emergency", FACILITY.emergency, "shelter", FACILITY.shelter, FACILITY.other], "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
      // resident reports: a filled dark circle = checked by an officer; a hollow one = not yet checked. Shape differs, not only colour.
      m.addLayer({ id: "reports-c", type: "circle", source: "reports", paint: {
        "circle-radius": 8, "circle-stroke-width": 3, "circle-stroke-color": ["case", ["get", "verified"], "#ffffff", "#9a3f00"],
        "circle-color": ["case", ["get", "verified"], "#00522c", "#ffffff"] } });
      m.on("click", "inlets-c", (ev) => { const id = ev.features?.[0]?.properties?.id as string; if (id) { ev.originalEvent.stopPropagation(); useStore.getState().toggleInlet(id); } });
      m.on("click", "zones-fill", (ev) => { const id = ev.features?.[0]?.properties?.id as string; if (id && !ev.defaultPrevented) useStore.getState().selectZone(id); });
      for (const l of ["inlets-c", "zones-fill", "fac-c"]) { m.on("mouseenter", l, () => (m.getCanvas().style.cursor = "pointer")); m.on("mouseleave", l, () => (m.getCanvas().style.cursor = "")); }
      const pop = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
      m.on("mousemove", "fac-c", (ev) => { const p = ev.features?.[0]?.properties; if (!p) return; const box = document.createElement("div"), name = document.createElement("b"); name.textContent = String(p.name); box.append(name, document.createElement("br"), String(p.type)); pop.setLngLat(ev.lngLat).setDOMContent(box).addTo(m); });
      m.on("mouseleave", "fac-c", () => pop.remove());
      m.on("mousemove", "reports-c", (ev) => { const p = ev.features?.[0]?.properties; if (!p) return; const d = document.createElement("div"); d.textContent = String(p.text); pop.setLngLat(ev.lngLat).setDOMContent(d).addTo(m); });
      m.on("mouseleave", "reports-c", () => pop.remove());
      // static layers
      (m.getSource("roads") as GeoJSONSource).setData({ type: "FeatureCollection", features: ds.roads.map((r) => ({ type: "Feature", properties: { id: r.id }, geometry: { type: "LineString", coordinates: r.pts.map(([x, y]) => xyToLonLat(ds, x, y)) } })) });
      (m.getSource("drains") as GeoJSONSource).setData({ type: "FeatureCollection", features: (ds.drains ?? []).map((d) => ({ type: "Feature", properties: { id: d.id, kind: d.kind, name: d.name ?? "", covered: d.covered }, geometry: { type: "LineString", coordinates: d.pts.map(([x, y]) => xyToLonLat(ds, x, y)) } })) });
      (m.getSource("buildings") as GeoJSONSource).setData({ type: "FeatureCollection", features: ds.buildings.map((b) => ({ type: "Feature", properties: { h: b.h }, geometry: { type: "Polygon", coordinates: [[...b.ring, b.ring[0]].map(([x, y]) => xyToLonLat(ds, x, y))] } })) });
      (m.getSource("facilities") as GeoJSONSource).setData({ type: "FeatureCollection", features: ds.facilities.map((f) => ({ type: "Feature", properties: { name: f.name, type: f.amenity.replace(/_/g, " "), cat: f.category }, geometry: { type: "Point", coordinates: xyToLonLat(ds, f.x, f.y) } })) });
      m.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");
      setReady(true);
    });
    return () => { m.remove(); map.current = null; };
  }, [ds]);

  const nav = useMemo<NavApi>(() => {
    const M = () => map.current!;
    // pending target so quick / held clicks accumulate instead of cancelling each other
    let pending: { bearing: number; pitch: number; zoom: number } | null = null;
    let pendingAt = 0;
    const base = () => (pending && performance.now() - pendingAt < 450 ? pending : { bearing: M().getBearing(), pitch: M().getPitch(), zoom: M().getZoom() });
    const go = (p: Partial<{ bearing: number; pitch: number; zoom: number }>, ms = 170) => {
      pending = { ...base(), ...p }; pendingAt = performance.now();
      M().easeTo({ ...pending, duration: ms });
    };
    const fit = () => { const [w, s, e, n] = ds.meta.bbox; pending = null; M().fitBounds([[w, s], [e, n]], { padding: 30, bearing: 0, pitch: 0, duration: 600 }); };
    return {
      zoomIn: () => go({ zoom: Math.min(19.5, base().zoom + 0.5) }), zoomOut: () => go({ zoom: Math.max(12.5, base().zoom - 0.5) }),
      rotate: (d) => go({ bearing: base().bearing + d * 18 }),
      tilt: (d) => go({ pitch: Math.min(70, Math.max(0, base().pitch - d * 10)) }),
      north: () => go({ bearing: 0 }, 400), reset: fit, top: () => go({ bearing: 0, pitch: 0 }, 450),
      onBearing: (cb) => {
        const m = M(); // capture: the map may already be removed when the cleanup runs
        const h = () => cb(-(m.getBearing() * Math.PI) / 180);
        m.on("rotate", h); h();
        return () => { try { m.off("rotate", h); } catch { /* map already disposed */ } };
      },
    };
  }, [ds]);

  useEffect(() => {
    if (!ready) return;
    (map.current!.getSource("zones") as GeoJSONSource).setData(zonesGeo(ds, res, base, mode));
    map.current!.setPaintProperty("zones-fill", "fill-color", (mode === "delta" ? CHANGE_FILL : INDEX_FILL) as ExpressionSpecification);
  }, [ready, ds, res, base, mode]);
  const statics = useMemo(() => drainStatics(ds), [ds]);
  useEffect(() => {
    if (!ready) return;
    (map.current!.getSource("inlets") as GeoJSONSource).setData({ type: "FeatureCollection", features: ds.inlets.map((inl, i) => ({ type: "Feature", properties: { id: inl.id, open: res.inletOpen[i], lvl: drainRisk ? statics[i].level : "", sel: inl.id === selInlet }, geometry: { type: "Point", coordinates: xyToLonLat(ds, inl.x, inl.y) } })) });
  }, [ready, ds, res.inletOpen, drainRisk, selInlet, statics]);
  useEffect(() => {   // centre the map on the drain picked in the Drains tab
    if (!ready || !selInlet) return;
    const inl = ds.inlets.find((q) => q.id === selInlet); if (!inl) return;
    const [lon, lat] = xyToLonLat(ds, inl.x, inl.y);
    map.current!.easeTo({ center: [lon, lat], zoom: Math.max(map.current!.getZoom(), 17.5), duration: 600 });
  }, [ready, ds, selInlet]);
  const reports = useStore((s) => s.reports.items); const showReports = useStore((s) => s.layers.reports);
  useEffect(() => {
    if (!ready) return;
    const pts = reportPositions(ds, reports).map(({ report: r, x, y }) => ({
      type: "Feature", properties: { verified: r.data_status === "verified", text: `${t(`kind.${r.kind}`)} · ${t(`depth.${r.depth_class}`)} · ${t(`st.${r.status}`)} · ${t(`dl.${r.data_status}`)} · ${ago(r.created_at, t)}${r.is_synthetic ? ` · ${t("tag.demo")}` : ""}` },
      geometry: { type: "Point", coordinates: xyToLonLat(ds, x, y) } }) as Feature);
    (map.current!.getSource("reports") as GeoJSONSource).setData({ type: "FeatureCollection", features: pts });
    map.current!.setLayoutProperty("reports-c", "visibility", showReports ? "visible" : "none");
  }, [ready, ds, reports, showReports, t]);
  const bucket = Math.floor((live?.t ?? 0) / 600);
  useEffect(() => {
    if (!ready) return;
    (map.current!.getSource("flood") as GeoJSONSource).setData(showFlood ? floodGeo(ds) : { type: "FeatureCollection", features: [] });
  }, [ready, ds, showFlood, bucket, res]);

  return (
    <div className="mapwrap">
      <div ref={el} className="map" />
      <div className="map-ctl">
        <div className="seg">
          {(["baseline", "scenario", "delta"] as Mode[]).map((m) => <button key={m} className={mode === m ? "on" : ""} disabled={m !== "scenario" && !base} title={m !== "scenario" && !base ? t("cmp.unavailable") : undefined} onClick={() => setMode(m)}>{t(`map.${m}`)}</button>)}
        </div>
        <label className="toggle"><input type="checkbox" checked={showFlood} onChange={(e) => setShowFlood(e.target.checked)} /><span>{t("map.flood")}</span></label>
      </div>
      {ready ? <div className="map-nav"><NavPad api={nav} mode="2d" /></div> : null}
      <div className="hint-bar">{t("nav.hint2d")}</div>
      <div className="map-foot">
        <div className="legend map-key">
          {([["key.drain", NAVY], ["key.blocked", DRAIN.blocked], ["key.health", FACILITY.health], ["key.emergency", FACILITY.emergency], ["key.shelter", FACILITY.shelter]] as const).map(([k, color], i) => (
            <span key={k} className="legend-row"><i className={i < 2 ? "dot-small" : "dot-big"} style={{ background: color }} />{t(k)}</span>
          ))}
          {showReports ? <>
            <span className="legend-row"><i className="dot-big" style={{ background: "#00522c" }} />{t("map.rep.verified")}</span>
            <span className="legend-row"><i className="dot-big" style={{ background: "#fff", borderColor: "#9a3f00" }} />{t("map.rep.citizen")}</span>
          </> : null}
        </div>
        <div className="map-note">{t("map.note")}{showReports ? ` ${t("map.rep.note")}` : ""}</div>
      </div>
    </div>
  );
}
