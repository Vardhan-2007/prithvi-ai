import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { loadTestDataset } from "./scenarios/engine/testUtils";

// The flood solver runs in a Web Worker in the browser; here it is replaced so the store logic can be tested alone.
vi.mock("./maps/twin3d/sim/simController", () => {
  const simData = { runId: 0, snaps: [], total: 0, done: false, playhead: 0, playing: true, speed: 600, tailH: 3, version: 0 };
  return {
    simData,
    startSim: vi.fn(() => { simData.runId++; simData.done = false; }),
    seek: vi.fn(), stopSim: vi.fn(),
    scenarioStorm: (sc: { rainfallMm: number }) => ({ mm: [sc.rainfallMm] }),
    onSimUpdate: () => () => {},
    peakAtPlayhead: (out: Float32Array) => { out.fill(0); return true; },
  };
});
vi.mock("./scenarios/engine/forecast", () => ({ getForecast: vi.fn() }));
vi.mock("./scenarios/engine/conditions", () => ({ getConditions: vi.fn() }));
vi.mock("./civic/api", () => ({ civic: { community: vi.fn() } }));

import { DEFAULT_SCENARIO, useStore } from "./store";
import { simData } from "./maps/twin3d/sim/simController";
import { getForecast } from "./scenarios/engine/forecast";
import { getConditions } from "./scenarios/engine/conditions";
import { civic } from "./civic/api";
import { isReplayOf, wasReplayOf } from "./scenarios/engine/source";
import { stepStorm } from "./maps/twin3d/sim/storm";

const ds = loadTestDataset();
const bw: number[] = JSON.parse(readFileSync(new URL("../public/data/baseline_water.json", import.meta.url), "utf8")).water;
const st = () => useStore.getState();
const storm = stepStorm([2, 8, 4], 1, { startIso: "2026-11-03T00:00+05:30", label: "t" });
const replay = { kind: "replay" as const, date: "2026-11-03", series: "actual" };

/** a promise the test settles by hand, to control the order in which answers arrive */
function deferred<T>() {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}
const fakeForecast = (hours: number, mm: number) => ({
  data: { hours, start_utc: "2026-12-21T00:00", source: { name: "test" }, cases: { low: { total_mm: mm, hyetograph_mm: [mm] }, likely: { total_mm: mm, hyetograph_mm: [mm] }, high: { total_mm: mm, hyetograph_mm: [mm] } } },
}) as never;

beforeEach(() => {
  vi.clearAllMocks();
  useStore.setState({ reports: { status: "idle", items: [], at: null, error: null }, scenario: { ...DEFAULT_SCENARIO }, liveMode: { on: false, hours: 24, status: "idle", forecast: null, caseKey: "likely", error: null }, conditions: { status: "idle", date: null, data: null } });
  st().init(ds, bw);
});

describe("problem B: a replay keeps its identity only while its inputs are untouched", () => {
  it("is a replay right after it is run", () => {
    st().runStorm(storm, "Replay", replay);
    expect(isReplayOf(st().scenario, "2026-11-03")).toBe(true);
  });
  it("stops being a replay when the rain, drains or pumps are changed by hand", () => {
    for (const patch of [{ rainfallMm: 20 }, { blockageFrac: 0.6 }, { pumps: true }, { overrides: { x: "blocked" as const } }]) {
      st().runStorm(storm, "Replay", replay);
      st().applyScenario(patch);
      expect(isReplayOf(st().scenario, "2026-11-03")).toBe(false);
      expect(wasReplayOf(st().scenario, "2026-11-03")).toBe(true);
    }
  });
  it("keeps the replay when the ground and sea data for that day arrive", async () => {
    vi.mocked(getConditions).mockResolvedValue({ soilWetness: 0.5, seaLevelM: 0.3 } as never);
    st().runStorm(storm, "Replay", replay);
    await st().loadConditions("2026-11-03");
    expect(st().scenario.soilWetness).toBe(0.5);
    expect(isReplayOf(st().scenario, "2026-11-03")).toBe(true);
  });
  it("no longer carries the replay's name once it has been changed", () => {
    st().runStorm(storm, "Replay 2026-11-03 · Rain that fell", replay);
    st().applyScenario({ blockageFrac: 0.7 });
    expect(st().scenario.name).toBe("Changed from: Replay 2026-11-03 · Rain that fell");
    st().applyScenario({ blockageFrac: 0.2 });   // a second change keeps that label instead of stacking another prefix
    expect(st().scenario.name).toBe("Changed from: Replay 2026-11-03 · Rain that fell");
  });
  it("is manual again after a preset or reset", () => {
    st().runStorm(storm, "Replay", replay);
    st().applyScenario({ ...DEFAULT_SCENARIO });
    expect(st().scenario.source?.kind).toBe("manual");
  });
});

describe("problem C: a result is compared only with a baseline of the same stage", () => {
  const finish = () => { simData.done = true; st().finalizeFromSim(); };
  it("uses the final baseline for a final result", () => {
    expect(st().result!.stage).toBe("provisional");
    expect(st().baseline!.stage).toBe("provisional");
    finish();
    expect(st().result!.stage).toBe("final");
    expect(st().baseline!.stage).toBe("final");
  });
  it("has no comparison at all when the final baseline file is missing", () => {
    st().init(ds, null);
    expect(st().baseline!.stage).toBe("provisional");   // provisional vs provisional is fine
    finish();
    expect(st().result!.stage).toBe("final");
    expect(st().baseline).toBeNull();                    // never final vs provisional
  });
  it("restores a provisional baseline when a new run starts", () => {
    st().init(ds, null); finish();
    st().applyScenario({ rainfallMm: 120 });
    expect(st().result!.stage).toBe("provisional");
    expect(st().baseline!.stage).toBe("provisional");
  });
});

describe("problem D: older weather answers never overwrite newer choices", () => {
  it("keeps the newest forecast when answers arrive out of order", async () => {
    const a = deferred<never>(), b = deferred<never>();
    vi.mocked(getForecast).mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    vi.mocked(getConditions).mockResolvedValue({ soilWetness: null, seaLevelM: null } as never);
    st().setLiveOn(true);          // request 1 (24 h)
    st().setLiveHours(48);         // request 2 (48 h) replaces it
    b.resolve(fakeForecast(48, 80)); await Promise.resolve(); await Promise.resolve();
    a.resolve(fakeForecast(24, 10)); await new Promise((r) => setTimeout(r, 0));
    expect(st().liveMode.forecast?.data.hours).toBe(48);
    expect(st().scenario.rainfallMm).toBe(80);
  });
  it("ignores an old forecast error that arrives after a newer success", async () => {
    const a = deferred<never>(), b = deferred<never>();
    vi.mocked(getForecast).mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    vi.mocked(getConditions).mockResolvedValue({ soilWetness: null, seaLevelM: null } as never);
    st().setLiveOn(true); st().setLiveHours(48);
    b.resolve(fakeForecast(48, 80)); await new Promise((r) => setTimeout(r, 0));
    a.reject(new Error("timeout")); await new Promise((r) => setTimeout(r, 0));
    expect(st().liveMode.status).toBe("ok");
    expect(st().liveMode.error).toBeNull();
  });
  it("drops a forecast that arrives after live mode was switched off", async () => {
    const a = deferred<never>();
    vi.mocked(getForecast).mockReturnValueOnce(a.promise);
    st().setLiveOn(true); st().setLiveOn(false);
    a.resolve(fakeForecast(24, 99)); await new Promise((r) => setTimeout(r, 0));
    expect(st().liveMode.forecast).toBeNull();
    expect(st().scenario.rainfallMm).toBe(DEFAULT_SCENARIO.rainfallMm);
  });
  it("keeps the newest ground and sea data when answers arrive out of order", async () => {
    const a = deferred<never>(), b = deferred<never>();
    vi.mocked(getConditions).mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    const p1 = st().loadConditions("2026-11-02"), p2 = st().loadConditions("2026-11-03");
    b.resolve({ soilWetness: 0.8, seaLevelM: 0.2 } as never); await p2;
    a.resolve({ soilWetness: 0.1, seaLevelM: 0.9 } as never); await p1;
    expect(st().scenario.soilWetness).toBe(0.8);
    expect(st().conditions.date).toBe("2026-11-03");
  });
  it("does not let a late replay-day answer overwrite a manual change", async () => {
    const a = deferred<never>();
    vi.mocked(getConditions).mockReturnValueOnce(a.promise);
    st().runStorm(storm, "Replay", replay);
    const p = st().loadConditions("2026-11-03");
    st().applyScenario({ soilWetness: 0.2 });          // the user sets the ground by hand while the data is on its way
    a.resolve({ soilWetness: 0.9, seaLevelM: 0.9 } as never); await p;
    expect(st().scenario.soilWetness).toBe(0.2);
    expect(st().scenario.seaLevelM ?? 0).toBe(0);
  });
});

describe("problem F: Scenario A is only ever a final result", () => {
  it("refuses to save a provisional result", () => {
    expect(st().result!.stage).toBe("provisional");
    st().saveRun();
    expect(st().saved).toBeNull();
  });
  it("saves the final result and keeps it while the scenario changes", () => {
    simData.done = true; st().finalizeFromSim();
    st().saveRun();
    const a = st().saved!.result;
    expect(a.stage).toBe("final");
    st().applyScenario({ blockageFrac: 0.1 });
    expect(st().saved!.result).toBe(a);
    st().clearSaved();
    expect(st().saved).toBeNull();
  });
});

describe("resident reports are separate from the scenario", () => {
  const rep = (zone_id: string) => ({ zone_id, lat: 0, lon: 0, kind: "other", depth_class: "unknown", status: "submitted", data_status: "citizen_reported", created_at: "2026-12-21T10:00:00Z", is_synthetic: false }) as never;
  it("loads the public list", async () => {
    vi.mocked(civic.community).mockResolvedValue({ note: "", reports: [rep("zone_001")] });
    await st().loadReports();
    expect(st().reports.status).toBe("ok"); expect(st().reports.items).toHaveLength(1);
  });
  it("keeps the newest answer when two arrive out of order", async () => {
    const a = deferred<never>(), b = deferred<never>();
    vi.mocked(civic.community).mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    const p1 = st().loadReports(), p2 = st().loadReports();
    b.resolve({ note: "", reports: [rep("zone_002"), rep("zone_003")] } as never); await p2;
    a.resolve({ note: "", reports: [rep("zone_001")] } as never); await p1;
    expect(st().reports.items).toHaveLength(2);
  });
  it("keeps the old list and says so when a refresh fails", async () => {
    vi.mocked(civic.community).mockResolvedValueOnce({ note: "", reports: [rep("zone_001")] });
    await st().loadReports();
    vi.mocked(civic.community).mockRejectedValueOnce(new Error("offline"));
    await st().loadReports();
    expect(st().reports.status).toBe("error"); expect(st().reports.items).toHaveLength(1); expect(st().reports.error).toBe("offline");
  });
  it("never changes the scenario result", async () => {
    const before = JSON.stringify(st().result!.zones.map((z) => z.index));
    vi.mocked(civic.community).mockResolvedValue({ note: "", reports: [rep("zone_001"), rep("zone_002")] });
    await st().loadReports();
    expect(JSON.stringify(st().result!.zones.map((z) => z.index))).toBe(before);
  });
});
