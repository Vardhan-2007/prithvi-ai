import { describe, expect, it } from "vitest";
import { EMPTY_SENSOR_STATE, mergeSensorOverrides, type SensorRow } from "./sensors";

const row = (inlet: string, blocked: boolean, stale = false): SensorRow =>
  ({ sensor_id: `s-${inlet}`, inlet_id: inlet, water_level_cm: blocked ? 30 : 2, ts: null, received_at: "", blocked, stale, lonlat: [0, 0] });

describe("drain sensor overrides", () => {
  it("blocks the inlet of a fresh blocked sensor and leaves user overrides alone", () => {
    const r = mergeSensorOverrides({ inlet_02: "cleared" }, [row("inlet_01", true), row("inlet_02", true), row("inlet_03", false), row("inlet_04", true, true)], EMPTY_SENSOR_STATE);
    expect(r.overrides).toEqual({ inlet_01: "blocked", inlet_02: "cleared" });
    expect(r.state.applied).toEqual(["inlet_01"]);
    expect(r.changed).toBe(true);
  });
  it("is stable while nothing changes, and undoes only its own override when the sensor clears", () => {
    const a = mergeSensorOverrides({ inlet_09: "blocked" }, [row("inlet_01", true)], EMPTY_SENSOR_STATE);
    const b = mergeSensorOverrides(a.overrides, [row("inlet_01", true)], a.state);
    expect(b.changed).toBe(false);
    const c = mergeSensorOverrides(b.overrides, [row("inlet_01", false)], b.state);
    expect(c.overrides).toEqual({ inlet_09: "blocked" });
    expect(c.state).toEqual(EMPTY_SENSOR_STATE);
  });
  it("respects a user who un-blocks a sensor inlet until that sensor clears", () => {
    const a = mergeSensorOverrides({}, [row("inlet_01", true)], EMPTY_SENSOR_STATE);
    const userCleared = { ...a.overrides }; delete userCleared.inlet_01;           // user clicked the inlet
    const b = mergeSensorOverrides(userCleared, [row("inlet_01", true)], a.state);
    expect(b.overrides).toEqual({}); expect(b.state.dismissed).toEqual(["inlet_01"]);
    const c = mergeSensorOverrides(b.overrides, [row("inlet_01", false)], b.state);
    expect(c.state).toEqual(EMPTY_SENSOR_STATE);
    const d = mergeSensorOverrides(c.overrides, [row("inlet_01", true)], c.state);   // blocks again later
    expect(d.overrides).toEqual({ inlet_01: "blocked" });
  });
  it("ignores inlets the dataset does not have", () => {
    const r = mergeSensorOverrides({}, [row("inlet_999", true)], EMPTY_SENSOR_STATE, new Set(["inlet_01"]));
    expect(r.overrides).toEqual({}); expect(r.changed).toBe(false);
  });
});
