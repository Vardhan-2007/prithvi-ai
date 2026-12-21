import { describe, expect, it } from "vitest";
import { comparableBaseline, isMaterialChange, isReplayOf, sourceAfterPatch, wasReplayOf } from "./source";
import { BASELINE } from "./risk";
import { stepStorm } from "../../maps/twin3d/sim/storm";
import type { Scenario, ScenarioSource } from "./types";

const replay: ScenarioSource = { kind: "replay", date: "2026-11-03", series: "actual" };
const storm = stepStorm([1, 2, 3], 1, { startIso: "2026-11-03T00:00+05:30", label: "x" });
const replaying: Scenario = { ...BASELINE, name: "Replay 2026-11-03", rainfallMm: 6, durationH: 3, storm, source: replay };

describe("what counts as a material change", () => {
  it("ignores patches that change nothing", () => {
    expect(isMaterialChange(replaying, { blockageFrac: replaying.blockageFrac, pumps: replaying.pumps })).toBe(false);
    expect(isMaterialChange(replaying, { name: "renamed" })).toBe(false);
  });
  it("catches rain, drains, pumps, ground and sea", () => {
    expect(isMaterialChange(replaying, { rainfallMm: 50 })).toBe(true);
    expect(isMaterialChange(replaying, { blockageFrac: 0.5 })).toBe(true);
    expect(isMaterialChange(replaying, { pumps: !replaying.pumps })).toBe(true);
    expect(isMaterialChange(replaying, { soilWetness: 0.7 })).toBe(true);
    expect(isMaterialChange(replaying, { seaLevelM: 1 })).toBe(true);
    expect(isMaterialChange(replaying, { overrides: { inlet_001: "blocked" } })).toBe(true);
  });
  it("treats moving the rain slider as a change even when it lands on the same total", () => {
    // the hour-by-hour shape is dropped, so it is a different storm
    expect(isMaterialChange(replaying, { rainfallMm: 6 })).toBe(true);
    expect(isMaterialChange({ ...replaying, storm: undefined }, { rainfallMm: 6 })).toBe(false);
  });
  it("compares overrides regardless of key order", () => {
    const a: Scenario = { ...BASELINE, name: "a", overrides: { b: "blocked", a: "cleared" } };
    expect(isMaterialChange(a, { overrides: { a: "cleared", b: "blocked" } })).toBe(false);
  });
});

describe("scenario source", () => {
  it("keeps the source for harmless patches and automatic fills", () => {
    expect(sourceAfterPatch(replaying, { name: "x" })).toEqual(replay);
    expect(sourceAfterPatch(replaying, { soilWetness: 0.4 }, { keepSource: true })).toEqual(replay);
  });
  it("turns any other scenario into a manual one that remembers where it came from", () => {
    const s = sourceAfterPatch(replaying, { rainfallMm: 90 });
    expect(s).toEqual({ kind: "manual", from: replay });
    expect(sourceAfterPatch({ ...replaying, source: s }, { rainfallMm: 10 })).toEqual(s);   // stays manual, origin kept
  });
  it("lets the caller name the source explicitly (replay, forecast, shared, demo)", () => {
    expect(sourceAfterPatch(replaying, { source: { kind: "shared" } })).toEqual({ kind: "shared" });
  });
  it("uses stable ids, not translated names", () => {
    const sc: Scenario = { ...replaying, name: "రీప్లే 2026-11-03 · వర్షం" };
    expect(isReplayOf(sc, "2026-11-03")).toBe(true);
    expect(isReplayOf(sc, "2026-11-02")).toBe(false);
    expect(wasReplayOf({ ...sc, source: { kind: "manual", from: replay } }, "2026-11-03")).toBe(true);
    expect(isReplayOf({ ...sc, source: { kind: "manual", from: replay } }, "2026-11-03")).toBe(false);
  });
});

describe("baseline comparison rule", () => {
  it("compares only results at the same stage", () => {
    const prov = { stage: "provisional" as const }, fin = { stage: "final" as const };
    expect(comparableBaseline(fin, prov)).toBeNull();
    expect(comparableBaseline(prov, fin)).toBeNull();
    expect(comparableBaseline(fin, fin)).toBe(fin);
    expect(comparableBaseline(fin, null)).toBeNull();
  });
});
