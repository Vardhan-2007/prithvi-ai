# 03. Gap analysis and the six problems (21 December 2026)

Priorities: **P0** must exist for the Innovision AP demo; **P1** should; **P2** later.

## Problems A to F

| | Problem | How reproduced | Status |
|---|---|---|---|
| A | Replay hits 0 of 4 reported places | Run in the browser on 21 Dec: 3 Nov gives **0 of 4**, nearest flagged zone 1,409 m; repeated from `data/validation/upgrade_check.json` (28 Jun 0 of 3; 2 Nov 0 of 4; 3 Nov 0 of 4, with 30 m terrain too) | **Open, not fixed.** See below |
| B | Replay identity decided by the scenario name | By code reading: a replay was recognised by `sc.name === nameFor(k)`, and a slider change kept the name, so a changed scenario was still scored as the replay | **Fixed** (`ScenarioSource`; tests in `source.test.ts`, `store.test.ts`) |
| C | A final result compared with a provisional baseline | By code reading: `finalizeFromSim` used `baselineFinal ?? baselineProvisional` | **Fixed**: the baseline is `null` when none exists at the same stage; every screen, CSV, JSON and explanation handles `null` |
| D | Weather answers arriving late overwrite newer choices | By code reading: only `liveMode.on` and the date were checked | **Fixed** with request counters; 5 tests that fail when the guard is removed |
| E | 72-hour run keeps every snapshot | Arithmetic: 17,024 cells × 2 arrays × 2 bytes = 68,096 B per snapshot; 2,250 snapshots (72 h + 3 h tail at 120 s) = **146.1 MiB**. A 24 h run is 52.6 MiB, the default 6 h run 17.5 MiB. **Not yet measured in a browser** | **Open, not fixed** |
| F | No genuine A versus B comparison | The Compare tab was always "baseline versus scenario" | **Fixed**: save a final result as A; B is the next final run; the table lists exactly which inputs changed and says when rain, ground or sea also changed |

### A. Why the validation still shows 0 hits (honest position)
- The rules were **not** changed to improve results, and nothing was invented.
- Known causes, in the existing validation document: coarse ground heights, smoothed rain (reanalysis, not gauges), assumed drain capacity.
- A 30 m terrain test did not add a hit on any day. Mapped drains were not tested (the map server failed).
- A random pick of five zones would hit about 1.5 of 4. The model is **not shown to beat guessing**. The app and the pitch must say so.
- Only 4 + 3 reports sit inside the pilot area; 7 reports cannot prove or disprove skill either way.
- Open work (P1): a diagnosis that checks whether the reported streets are inside a modelled catchment at all, using the earlier `docs/validation-diagnosis` branch measurements. Decision needed from the team about that branch.

### E. Plan (not done)
Keep every N-th snapshot for long runs (stride chosen so memory stays under about 30 MiB) and keep the **running peak depth** separately so peaks are not lost. The playback, `bracket()` and the frontier logic index snapshots by `time / 120 s`, so the change must touch those together and be tested by comparing the peak with a full-resolution run. Measure memory in a browser before and after.

## Gaps against the Innovision brief

| Gap | Priority | Needs |
|---|---|---|
| Citizen portal (mobile-first reports, reference number, tracking) | P0 | Backend storage, a decision on database (see DECISIONS.md) |
| Municipal dashboard with login and roles | P0 | Authentication design; demo organisation clearly labelled |
| Report verification, assignment, status history | P0 | Storage |
| Server-side storage, migrations, seed data | P0 | SQLite first (Postgres-compatible); PostGIS draft exists but is unused |
| Interventions compared by re-simulation | P1 | **Done** (Milestone 5) |
| Budget planning with re-simulation | P1 | **Partly done**: packages re-simulated with placeholder costs; real costs and a spend-limit search not built |
| AI honesty panel (what is physics, rules, statistics, retrieval) | P1 | Documentation + a small screen |
| Machine learning | P2 | **No labelled data.** An ML model trained on this simulator's own output would learn the simulator, not Kakinada. Not to be claimed. |
| Accessibility ≥ 90 | P1 | Run Lighthouse and record the real number |
| Pitch deck, scripts, jury Q&A, team documents | P1 | Writing; after the product exists |

## Event rules (must be read before relying on any of the above)
The brief requires reading the official Innovision AP rules and not assuming reuse of earlier work is allowed. **They have not been supplied or read.** Until the user provides them, the docs record the pre-Innovision work (everything up to `58bfe33`) separately from the Innovision work (commits on this branch).
