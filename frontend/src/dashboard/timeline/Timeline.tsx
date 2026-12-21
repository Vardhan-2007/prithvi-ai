import { useEffect, useRef } from "react";
import { useStore } from "../../store";
import { simData, seek, totalSeconds, frontierSeconds, onSimUpdate, scenarioStorm } from "../../maps/twin3d/sim/simController";
import { stormPeakMmH, stormRateMmH } from "../../maps/twin3d/sim/storm";
import { useT } from "../../components/i18n/i18n";
import { statusSentence } from "./status";

const SPEEDS = [150, 300, 600, 1200, 2400];
const fmt = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;

export function Timeline() {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useStore((s) => s.live);
  const playing = useStore((s) => s.playing);
  const speed = useStore((s) => s.speed);
  const scenario = useStore((s) => s.scenario);
  const setPlaying = useStore((s) => s.setPlaying);
  const setSpeed = useStore((s) => s.setSpeed);

  const draw = () => {
    const c = canvas.current; if (!c) return;
    const dpr = Math.min(window.devicePixelRatio, 2), w = c.clientWidth, h = c.clientHeight;
    if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
    const g = c.getContext("2d")!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const total = totalSeconds() || 1, front = frontierSeconds(), head = simData.playhead;
    const storm = scenarioStorm(scenario);
    const css = getComputedStyle(c), token = (name: string) => css.getPropertyValue(name).trim();
    const passed = token("--link"), ready = token("--line-strong"), waiting = token("--line");
    const n = Math.floor(w / 5), peak = stormPeakMmH(storm);
    for (let i = 0; i < n; i++) {
      const ts = ((i + 0.5) / n) * total, r = stormRateMmH(storm, ts);
      const bh = 6 + (r / Math.max(peak, 1)) * (h - 26);
      g.fillStyle = ts <= head ? passed : ts <= front ? ready : waiting;
      g.fillRect(i * 5, h - 14 - bh, 2.4, bh);
    }
    const x = (head / total) * w;
    g.fillStyle = token("--text"); g.fillRect(x - 1, 0, 2, h - 12);
    g.fillStyle = token("--muted"); g.font = "11px 'Segoe UI', system-ui, sans-serif"; g.textBaseline = "alphabetic";
    const every = Math.max(1, Math.ceil(total / 3600 / Math.max(1, Math.floor(w / 44))));   // room for each hour label
    for (let hr = 0; hr * 3600 <= total; hr += every) {
      const tx = (hr * 3600 / total) * w; if (tx < w - 14) g.fillText(`${hr}h`, tx + 2, h - 2);
    }
  };
  useEffect(() => { draw(); });
  useEffect(() => onSimUpdate(draw), [scenario]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {   // the canvas holds drawn colours, so redraw it when the light or dark view is switched
    const watch = new MutationObserver(draw);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watch.disconnect();
  }, [scenario]); // eslint-disable-line react-hooks/exhaustive-deps

  const pointerSeek = (e: React.PointerEvent) => {
    const c = canvas.current!, r = c.getBoundingClientRect();
    seek(((e.clientX - r.left) / r.width) * totalSeconds());
  };

  return (
    <footer className="timeline">
      <div className="tl-status" aria-live="polite">{statusSentence(t, live, scenarioStorm(scenario))}</div>
      <div className="tl-main">
        <button className="play" aria-label={playing ? "Pause" : "Play"} onClick={() => {
          if (!playing && simData.playhead >= totalSeconds() - 1) seek(0);
          setPlaying(!playing);
        }}>{playing ? "❚❚" : "▶"}</button>
        <div className="tl-scrub">
          <canvas ref={canvas} onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); pointerSeek(e); }} onPointerMove={(e) => { if (e.buttons) pointerSeek(e); }} />
          <div className="tl-times"><span>{fmt(live?.t ?? 0)} / {fmt(totalSeconds())}</span>
            <span className="muted">{t("tl.computed", { p: Math.round((Math.min(1, frontierSeconds() / (totalSeconds() || 1))) * 100) })}</span></div>
        </div>
        <label className="speed">{t("tl.speed")}
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {SPEEDS.map((s) => <option key={s} value={s}>{s / 60 >= 1 ? `${s / 60} min/s` : `${s} s/s`}</option>)}
          </select>
        </label>
      </div>
    </footer>
  );
}
