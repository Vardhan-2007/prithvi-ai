// A flat map of the pilot drawn straight from the dataset (no tiles, works offline). North is up.
import { useMemo, useRef, type MouseEvent } from "react";
import type { Dataset, ScenarioResult } from "../scenarios/engine/types";
import { isPlace } from "../scenarios/engine/risk";
import { mainStreets } from "../scenarios/engine/streets";

export interface MapMark { zoneId: string; label: string }

export function AreaMap({ ds, result, marks, title, plain, onPick, pin }: {
  ds: Dataset; result: ScenarioResult; marks: MapMark[]; title: string;
  plain?: boolean;                                   // no simulated squares: used where the map shows real reports, not the practice storm
  onPick?: (x: number, y: number) => void;           // makes the map tappable; x, y in metres from the south-west corner
  pin?: { x: number; y: number } | null;
}) {
  const [W, H] = ds.meta.size_m;
  const svgRef = useRef<SVGSVGElement>(null);
  const pick = (e: MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current; const m = svg?.getScreenCTM();
    if (!onPick || !svg || !m) return;
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const q = pt.matrixTransform(m.inverse());
    onPick(q.x, H - q.y);
  };
  const size = ds.zones.size_m;
  const at = ([x, y]: [number, number]) => `${x.toFixed(1)},${(H - y).toFixed(1)}`;
  const ring = (pts: [number, number][]) => `M${pts.map(at).join("L")}Z`;
  const line = (pts: [number, number][]) => `M${pts.map(at).join("L")}`;

  // the base map never changes, only the coloured squares and the numbers on top of it do
  const base = useMemo(() => {
    const big = (cls: string) => cls === "primary" || cls === "secondary" || cls === "tertiary";
    return {
      buildings: ds.buildings.map((b) => ring(b.ring)).join(""),
      water: ds.water.map((w) => ring(w.ring)).join(""),
      major: ds.roads.filter((r) => big(r.cls)).map((r) => line(r.pts)).join(""),
      minor: ds.roads.filter((r) => !big(r.cls)).map((r) => line(r.pts)).join(""),
      streets: mainStreets(ds, 6, 220),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ds]);

  const flagged = plain ? [] : ds.zones.zones.flatMap((z, i) => {
    const band = result.zones[i]?.band;
    return isPlace(z) && (band === "higher" || band === "highest") ? [{ z, band }] : [];
  });

  return (
    <svg ref={svgRef} className={`areamap${onPick ? " pickable" : ""}`} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} onClick={onPick ? pick : undefined}>
      <rect className="am-ground" width={W} height={H} />
      <path className="am-water" d={base.water} />
      <path className="am-case" d={base.minor} strokeWidth="11" />
      <path className="am-case" d={base.major} strokeWidth="19" />
      <path className="am-road" d={base.minor} strokeWidth="7" />
      <path className="am-road" d={base.major} strokeWidth="13" />
      <path className="am-bldg" d={base.buildings} />
      <g>
        {flagged.map(({ z, band }) => (
          <rect key={z.id} className={`am-zone ${band}`} x={z.ix * size + 3} y={H - (z.iy + 1) * size + 3} width={size - 6} height={size - 6} rx="10" />
        ))}
      </g>
      {ds.facilities.filter((f) => f.category !== "other").map((f) => <circle key={f.id} className={`am-fac ${f.category}`} cx={f.x} cy={H - f.y} r="13" />)}
      <g className="am-street">
        {base.streets.map((s) => {
          let deg = (-s.angle * 180) / Math.PI;
          if (deg > 90) deg -= 180; else if (deg < -90) deg += 180;   // never upside down
          // keep the whole name inside the picture: slide it in from an edge (along the street, for a straight one)
          const half = s.name.length * 10;
          const rx = Math.abs(Math.cos(s.angle)) * half + 20, ry = Math.abs(Math.sin(s.angle)) * half + 20;
          const x = Math.min(W - rx, Math.max(rx, s.x)), y = Math.min(H - ry, Math.max(ry, H - s.y));
          return <text key={s.name} transform={`translate(${x} ${y}) rotate(${deg})`} dy="-12">{s.name}</text>;
        })}
      </g>
      {pin ? <g className="am-pin" transform={`translate(${pin.x} ${H - pin.y})`}><circle r="34" /><circle r="9" className="am-pin-dot" /></g> : null}
      {marks.map((m, i) => {
        const z = ds.zones.zones.find((q) => q.id === m.zoneId);
        if (!z) return null;
        return (
          <g key={m.zoneId} className="am-mark" transform={`translate(${z.cx} ${H - z.cy})`}>
            <title>{`${i + 1}. ${m.label}`}</title>
            <circle r="40" />
            <text dy="17">{i + 1}</text>
          </g>
        );
      })}
    </svg>
  );
}
