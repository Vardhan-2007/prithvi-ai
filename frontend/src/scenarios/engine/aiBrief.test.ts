import { describe, expect, it } from "vitest";
import { AI_PLACES, briefingBody } from "./aiBrief";
import type { Action, BriefItem } from "./brief";

const place = (n: number, actions: Action[]) => ({
  zoneId: `zone_00${n}`, certainty: n ? "maybe" : "sure", index: 60, actions,
  facilities: [{ id: "n1", name: "Hospital" }], street: "Main Road",
}) as unknown as BriefItem;

describe("briefingBody", () => {
  const places = [
    place(0, [{ kind: "clear", inlets: ["inlet_01", "inlet_02"] }, { kind: "prepump" }, { kind: "access", names: ["Hospital"] }, { kind: "inspect" }]),
    ...[1, 2, 3, 4, 5, 6].map((n) => place(n, [{ kind: "pump" }, { kind: "inspect" }])),
  ];
  const body = briefingBody({ stage: "ready", rainMm: 100.04, durationH: 6, blockageFrac: 0.25, sure: 1, maybe: 6, drains: 2, pumps: 7, places });

  it("sends numbers and ids only, no names", () => {
    expect(body).toMatchObject({ rain_mm: 100, blockage_pct: 25, drains_to_clear: 2, pump_jobs: 7 });
    expect(body.places[0]).toEqual({ zone_id: "zone_000", certainty: "sure", index: 60, blocked_inlets: ["inlet_01", "inlet_02"], pump: "consider", facility_ids: ["n1"] });
    expect(JSON.stringify(body)).not.toMatch(/Hospital|Main Road/);
  });

  it("keeps to the most urgent places", () => {
    expect(body.places).toHaveLength(AI_PLACES);
    expect(body.places[1]).toMatchObject({ pump: "placed", blocked_inlets: [], facility_ids: [] });
  });
});
