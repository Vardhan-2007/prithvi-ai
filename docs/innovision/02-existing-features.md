# 02. Existing features and their status (21 December 2026)

Status words follow the brief: **Verified** = implemented and covered by a passing test or a check I ran;
**Unverified** = implemented, no test or check; **Partial**; **Missing**; **Experimental**; **External data**; **Future**.

| Feature | Status | Evidence / note |
|---|---|---|
| Shallow-water flood solver (web) | Verified | `floodSolver.test.ts`; same results as Python by `test_solver_parity.py` |
| Python reference solver | Verified | `backend/tests/test_simulation.py`, `test_solver_parity.py` |
| Risk index, 272 zones, explainable factors | Verified | `risk.test.ts`, `risk.stages.test.ts`, `test_parity.py` |
| Provisional vs final score stages | Verified | `risk.stages.test.ts`; baseline stage rule added 21 Dec (`store.test.ts`) |
| Drain blockage, per-drain overrides, pumps | Verified | `drains.test.ts`, `control.test.ts` |
| Live mode (ECMWF ensemble via Open-Meteo) | Verified (parsing) / Unverified (live network) | `forecast.test.ts` uses fixtures; the live forecast call was not exercised in this audit (the Replay archive call did work on 21 Dec) |
| Ground wetness and sea level | Verified (parsing) | `conditions.test.ts`; effects are **assumed**, not calibrated |
| Storm replay and scoring against reports | Verified (logic) | `replay.test.ts`; result today is **0 of 4**, and the app says it does not beat guessing |
| Field reports (browser only) | Partial | `fieldReports.ts` stores in this browser's local storage; nothing is shared or verified server-side |
| Priority list, officer brief (English/Telugu) | Verified | `brief.test.ts`; Telugu text **not** checked by a native reader |
| Control Room: readiness, action list, Excel, CAP draft | Verified | `control.test.ts`; the alert is never sent |
| Budget plan ("what money buys") | Verified (logic) | `budget.test.ts`; costs are placeholders |
| Package comparison by re-simulation | Verified (tests, browser) | `interventions.test.ts`; placeholder costs, model results on assumed drains |
| Road routes with water cut-off | Verified (logic) | `routing.test.ts`; not a certified safe route |
| Shareable scenario links | Verified | `share.test.ts` |
| Assistant (BM25, cited, abstains) | Verified | `rag/tests`, `localRetrieval.test.ts` |
| IBM Granite draft note | Experimental | `test_ai.py`, `aiBrief.test.ts` use a stand-in; real watsonx.ai **never called** |
| 3D twin, 2D map, Compare view | Verified in browser / no automated test | Checked by eye on 20–21 Dec |
| Home page, answer bar, How to use | Verified in browser | 20–21 Dec; Telugu unreviewed |
| English and Telugu interface | Partial | All keys exist in both; no native review |
| Baseline-vs-scenario comparison | Fixed 21 Dec | Was able to compare final vs provisional; now never (`store.test.ts`) |
| Scenario A vs scenario B | **Missing** | The existing "Compare" is always against a fixed baseline |
| Citizen reporting with server storage | **Implemented and verified (demo scale)** | `backend/api/civic.py`, `frontend/src/civic/`; 36 backend + 23 frontend tests; filed a report through the real form against the real API in the browser |
| Complaint tracking | **Implemented and verified** | Track tab; the resident sees only notes an officer marked public |
| Municipal verification / assignment workflow | **Implemented and verified (demo scale)** | Officer desk: sign-in, priority points, verify/reject/duplicate/assign/progress/resolve/close with roles |
| Database, users, roles, authentication | **Partial** | SQLite + migrations, two roles, server-side checks (tested). `schema.sql` PostGIS draft still unused |
| Mobile-first citizen portal | **Implemented; checked at 360 px in a desktop browser** | No sideways scroll; **not tried on a real phone** |
| Resident reports on the simulator (2D map layer + "Resident reports and this scenario" card) | **Implemented and verified in browser** | Counts only; reports never change the scenario; 3D view does not show them |
| Offline queue | **Implemented and verified** | Held on the device, sent when the service returns (tested in browser by stopping the API); voice reporting, notifications **Missing** |
| Machine-learning component | **Missing / Future** | No labelled data to train on (see `03-gap-analysis.md`) |
| Lighthouse accessibility ≥ 90 | **Not measured** | |
| Rain-gauge or radar rain | **External data** | Not available; replays use ERA5 reanalysis |
| Real drain map | **External data** | Not available; 56 proxy inlets |
