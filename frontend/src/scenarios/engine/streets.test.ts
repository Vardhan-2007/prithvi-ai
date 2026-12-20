import { describe, expect, it } from "vitest";
import { mainStreets } from "./streets";
import type { Road } from "./types";

const road = (name: string | null, pts: [number, number][]) => ({ id: "r", cls: "residential", name, width: 6, oneway: false, nodes: [], pts }) as Road;

describe("mainStreets", () => {
  it("picks the longest named streets and writes each name half way along its longest piece", () => {
    const got = mainStreets({ roads: [
      road("Short", [[0, 500], [100, 500]]),
      road("Long", [[0, 0], [400, 0]]),
      road("Long", [[400, 0], [500, 0]]),
      road(null, [[0, 900], [900, 900]]),
    ] }, 5, 10);
    expect(got.map((s) => s.name)).toEqual(["Long", "Short"]);
    expect(got[0]).toMatchObject({ x: 200, y: 0, angle: 0 });
  });

  it("skips a name that would sit on top of another, and stops at n", () => {
    const roads = [road("A", [[0, 0], [300, 0]]), road("B", [[0, 5], [290, 5]]), road("C", [[0, 400], [200, 400]]), road("D", [[0, 800], [100, 800]])];
    expect(mainStreets({ roads }, 2, 100).map((s) => s.name)).toEqual(["A", "C"]);
  });
});
