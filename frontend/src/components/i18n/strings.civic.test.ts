import { describe, expect, it } from "vitest";
import { CIVIC_STRINGS } from "./strings.civic";
import { CORE_STRINGS } from "./strings";
import { KINDS, DEPTHS, STATUSES, MOVES } from "../../civic/types";

const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

describe("citizen portal and desk strings", () => {
  it("every string has English and Telugu, and Telugu keeps the same {placeholders}", () => {
    for (const [k, v] of Object.entries(CIVIC_STRINGS)) {
      expect(v.en.length, k).toBeGreaterThan(0); expect(v.te.length, k).toBeGreaterThan(0);
      expect(slots(v.te), k).toBe(slots(v.en));
      expect(/[\u0C00-\u0C7F]/.test(v.te), `${k} has no Telugu letters`).toBe(true);
    }
  });
  it("does not silently replace a string that already existed", () => {
    expect(Object.keys(CIVIC_STRINGS).filter((k) => k in CORE_STRINGS)).toEqual([]);
  });
  it("has a label for every kind, depth, status, move and data label the screens can show", () => {
    const need = [...KINDS.map((k) => `kind.${k}`), ...DEPTHS.map((d) => `depth.${d}`), ...STATUSES.map((s) => `st.${s}`),
      ...Object.values(MOVES).flat().map((m) => `mv.${m.to}`), "dl.citizen_reported", "dl.verified", "role.officer", "role.supervisor",
      "dk.basis.simulated", "dk.basis.citizen-reported", "dk.basis.mapped", "rf.when.0", "rf.when.1", "rf.when.3", "rf.when.24"];
    for (const k of need) expect(CIVIC_STRINGS[k], k).toBeDefined();
  });
});
