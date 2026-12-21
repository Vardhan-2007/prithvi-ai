// The state of the package comparison lives here, not inside the card, so the runs keep going (and their results stay)
// when the person looks at another tab and comes back. Only the Cancel button stops them.
import { create } from "zustand";
import type { Costs } from "../../scenarios/engine/budget";
import { outcome, packageCost, packageScenario, quickFlagged, type Outcome, type Package } from "../../scenarios/engine/interventions";
import { finalFromPeakMm, floodFacts, solverInitFor } from "../../scenarios/engine/rerun";
import type { Dataset, Scenario } from "../../scenarios/engine/types";
import { runBatch, type BatchHandle } from "../../maps/twin3d/sim/batchRunner";

export interface Done { key: string; base: Outcome; pkgs: { pkg: Package; out: Outcome }[] }
interface Runs {
  progress: Record<string, number> | null;      // null = not running
  done: Done | null;
  error: string;
  start(ds: Dataset, sc: Scenario, order: string[], packages: Package[], costs: Costs, key: string): Promise<void>;
  cancel(): void;
}
let handle: BatchHandle | null = null;

export const useRuns = create<Runs>((set) => ({
  progress: null, done: null, error: "",
  async start(ds, sc, order, packages, costs, key) {
    if (handle) return;                                   // one comparison at a time
    set({ error: "", progress: { none: 0, ...Object.fromEntries(packages.map((p) => [p.id, 0])) } });
    const jobs = [{ id: "none", init: solverInitFor(ds, sc) }, ...packages.map((p) => ({ id: p.id, init: solverInitFor(ds, packageScenario(sc, order, p)) }))];
    const h = runBatch(jobs, (id, f) => set((s) => (s.progress ? { progress: { ...s.progress, [id]: f } } : s)));
    handle = h;
    try {
      const peaks = await h.promise;
      const baseRes = finalFromPeakMm(ds, sc, peaks.get("none")!);
      const base = outcome(ds, "none", 0, baseRes, floodFacts(ds, peaks.get("none")!), null);
      const baseWater = baseRes.zones.map((z) => z.factors.water);
      const pkgs = packages.map((pkg) => {
        const s2 = packageScenario(sc, order, pkg);
        const r = finalFromPeakMm(ds, s2, peaks.get(pkg.id)!);
        return { pkg, out: outcome(ds, pkg.id, packageCost(sc, order, pkg, costs), r, floodFacts(ds, peaks.get(pkg.id)!), quickFlagged(ds, s2, baseWater)) };
      });
      set({ done: { key, base, pkgs } });
    } catch (e) {
      if (!(e instanceof Error && e.message === "cancelled")) set({ error: e instanceof Error ? e.message : String(e) });
    } finally { handle = null; set({ progress: null }); }
  },
  cancel() { handle?.cancel(); },
}));
