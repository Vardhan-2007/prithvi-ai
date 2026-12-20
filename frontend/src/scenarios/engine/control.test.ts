import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildBrief, rangeCases } from "./brief";
import { actionPlaces, buildTasks, csvCell, loadTaskStates, saveTaskStates, taskSummary, tasksCsv, updateTask, TASKS_KEY } from "./actions";
import { capXml, xmlEscape, type CapText } from "./cap";
import { isoIst, max24hMm, rainClass, refNumber, stageFor } from "./readiness";
import { chanceOfHit, scoreReports, type ObservedReport } from "./replay";
import { BASELINE, evaluate } from "./risk";
import { stepStorm } from "../../maps/twin3d/sim/storm";
import { loadTestDataset } from "./testUtils";
import type { Scenario } from "./types";

const ds = loadTestDataset();
const sc: Scenario = { ...BASELINE, name: "test", rainfallMm: 150, durationH: 6, blockageFrac: 0.3 };
const brief = (s: Scenario) => buildBrief(ds, evaluate(ds, s), rangeCases(s), ds.zones.zones.length);

describe("readiness", () => {
  it("uses the IMD 24-hour class limits", () => {
    const at = [0, 0.1, 2.4, 2.5, 15.5, 15.6, 64.4, 64.5, 115.5, 115.6, 204.4, 204.5, 400].map(rainClass);
    expect(at).toEqual(["none", "veryLight", "veryLight", "light", "light", "moderate", "moderate", "heavy", "heavy", "veryHeavy", "veryHeavy", "extreme", "extreme"]);
  });
  it("takes the wettest 24 hours of a longer storm, not its total", () => {
    const mm = Array.from({ length: 72 }, (_, i) => (i < 48 ? 1 : 3));   // 48 h at 1 mm, then 24 h at 3 mm
    const long = { ...sc, storm: stepStorm(mm, 1), rainfallMm: 120, durationH: 72 };
    expect(max24hMm(long)).toBe(72);
    expect(max24hMm(sc)).toBe(150);
  });
  it("raises the stage with the rain, and for a place flagged for certain", () => {
    expect(stageFor("light", 0)).toBe("routine");
    expect(stageFor("moderate", 1)).toBe("ready");
    expect(stageFor("heavy", 0)).toBe("ready");
    expect(stageFor("veryHeavy", 0)).toBe("deploy");
    expect(stageFor("extreme", 0)).toBe("emergency");
  });
  it("writes Indian time with its offset, across midnight UTC", () => {
    const d = new Date("2026-12-20T20:00:05Z");
    expect(isoIst(d)).toBe("2026-12-21T01:30:05+05:30");
    expect(refNumber(d)).toBe("PRV/KKD/FLOOD/20261221-013005");
  });
});

describe("action list", () => {
  const b = brief(sc);
  const { places, standby } = actionPlaces(b);
  const tasks = buildTasks(places);

  it("lists sure places first and accounts for every maybe place", () => {
    expect(places.length + standby).toBe(b.counts.sure + b.counts.maybe);
    expect(places.length).toBeGreaterThan(6);
    const firstMaybe = places.findIndex((p) => p.certainty === "maybe");
    if (firstMaybe >= 0) expect(places.slice(firstMaybe).every((p) => p.certainty === "maybe")).toBe(true);
  });
  it("never drops a sure place, and puts maybe places on standby beyond the limit", () => {
    const short = actionPlaces(b, 1);
    expect(short.places.filter((p) => p.certainty === "sure")).toHaveLength(b.counts.sure);
    expect(short.places.length).toBe(Math.max(1, b.counts.sure));
    expect(short.places.length + short.standby).toBe(b.counts.sure + b.counts.maybe);
  });
  it("gives each job its own id", () => {
    expect(new Set(tasks.map((t) => t.id)).size).toBe(tasks.length);
    expect(tasks.filter((t) => t.team === "inspect")).toHaveLength(places.length);
  });
  it("counts done jobs only among the current ones", () => {
    let states = updateTask({}, tasks[0].id, { status: "done", owner: "AE, ward 4" }, "2026-12-20T00:00:00Z");
    states = updateTask(states, "zone_gone:inspect", { status: "done" }, "2026-12-20T00:00:00Z");
    const s = taskSummary(tasks, states);
    expect(s.done).toBe(1); expect(s.total).toBe(tasks.length);
    expect(states[tasks[0].id].owner).toBe("AE, ward 4");
  });
  it("makes a spreadsheet that cannot run a typed formula", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell(-3)).toBe("-3");
    const states = updateTask({}, tasks[0].id, { owner: "Ravi, AE" }, "now");
    const csv = tasksCsv("REF-1", tasks, states, { head: ["a", "b"], place: (i) => i.zoneId, team: (x) => x, job: (a) => a.kind, certainty: (c) => c, status: (s) => s });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.trim().split("\r\n")).toHaveLength(tasks.length + 1);
    expect(csv).toContain("\"Ravi, AE\",todo,now");
  });

  describe("storage", () => {
    const box = new Map<string, string>();
    beforeEach(() => {
      box.clear();
      vi.stubGlobal("localStorage", { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) });
    });
    it("saves and reloads, and ignores damaged data", () => {
      const states = updateTask({}, "a", { status: "doing" }, "now");
      expect(saveTaskStates(states)).toBe(true);
      expect(loadTaskStates()).toEqual(states);
      box.set(TASKS_KEY, "not json"); expect(loadTaskStates()).toEqual({});
      box.set(TASKS_KEY, "{\"a\":{\"status\":\"lost\"},\"b\":null}"); expect(loadTaskStates()).toEqual({});
    });
  });
});

describe("draft CAP alert", () => {
  const text: CapText = { language: "en-IN", event: "E", senderName: "S", headline: "A & <B>", description: "D", instruction: "I", areaDesc: "Area" };
  const xml = capXml({ identifier: "PRV/KKD 1,<2>", sent: new Date("2026-12-20T10:00:00Z"), stage: "deploy", bbox: ds.meta.bbox, texts: [text, { ...text, language: "te-IN" }] });

  it("is always a restricted draft", () => {
    expect(xml).toContain("<status>Draft</status>");
    expect(xml).toContain("<scope>Restricted</scope>");
    expect(xml).not.toContain("Actual");
  });
  it("keeps the CAP element order and escapes text", () => {
    const order = ["identifier", "sender", "sent", "status", "msgType", "scope", "restriction", "note", "info"].map((n) => xml.indexOf(`<${n}>`));
    expect(order.every((v) => v > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(xml).toContain("<headline>A &amp; &lt;B&gt;</headline>");
    expect(xml).toContain("<identifier>PRV/KKD-1-2&gt;</identifier>");
    expect(xml).toContain("<severity>Severe</severity>");
    expect(xml.match(/<info>/g)).toHaveLength(2);
    expect(xml).toContain("<sent>2026-12-20T15:30:00+05:30</sent>");
    expect(xmlEscape("a\u0001b")).toBe("ab");
  });
  it("closes the area polygon, latitude first", () => {
    const pts = /<polygon>(.*?)<\/polygon>/.exec(xml)![1].split(" ");
    expect(pts).toHaveLength(5);
    expect(pts[0]).toBe(pts[4]);
    const [w, s] = ds.meta.bbox;
    expect(pts[0]).toBe(`${s},${w}`);
  });
});

describe("chance yardstick", () => {
  it("is the chance that a random pick touches the place", () => {
    expect(chanceOfHit(10, 0, 3)).toBe(0);
    expect(chanceOfHit(10, 10, 1)).toBe(1);
    expect(chanceOfHit(10, 1, 1)).toBeCloseTo(0.1);
    expect(chanceOfHit(4, 2, 2)).toBeCloseTo(1 - 1 / 6);
    expect(chanceOfHit(10, 3, 0)).toBe(0);
  });
  it("is added to the replay score", () => {
    const res = evaluate(ds, sc);
    const z = ds.zones.zones[0];
    const { origin, m_per_deg } = ds.meta;
    const report: ObservedReport = {
      event_date: "2026-11-03", place_name: "spot", source_url: "https://example.org", source_type: "news",
      lon: origin.lon + z.cx / m_per_deg.lon, lat: origin.lat + z.cy / m_per_deg.lat,
    };
    const out = scoreReports(ds, res, [report], "2026-11-03");
    expect(out.flagged).toBe(res.zones.filter((x) => x.band === "higher" || x.band === "highest").length);
    expect(out.chanceHits).toBeGreaterThan(0);
    expect(out.chanceHits).toBeLessThan(1);
  });
});
