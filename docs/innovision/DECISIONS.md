# Decisions

| # | Date | Decision | Why | Revisit if |
|---|---|---|---|---|
| 1 | 2026-12-21 | Work on branch `feature/innovision-ap-prithvi-2.0` cut from `feature/gov-ui` (58bfe33), because PR 7 is not merged | Keeps the Innovision work separate and history intact | PR 7 merges: rebase onto `main` |
| 2 | 2026-12-21 | When no baseline exists at the same scoring stage, **show no comparison** instead of recomputing or falling back | A fall-back mixes provisional and final numbers; recomputing needs a second full flood run per change | Baseline file is guaranteed present |
| 3 | 2026-12-21 | Scenario identity comes from a stable `source` field, not the translated name | Names change with language and are editable | |
| 4 | 2026-12-21 | A changed replay is renamed "Changed from: …" and no longer scored against reports | Prevents a changed scenario being presented as the real day | |
| 5 | 2026-12-21 | Scenario A can only be a **final** result | A provisional result has no simulated water | |
| 6 | 2026-12-21 | No machine learning is claimed | No labelled data exists; training on the simulator's output proves nothing | Real gauge/report data is obtained |
| 7 | 2026-12-21, **confirmed by the user** | Storage: SQLite with Postgres-compatible SQL and migrations first; PostgreSQL/PostGIS on the host later | No Postgres is installed locally; the demo must run on a laptop | Team confirms a hosted Postgres |
| 8 | 2026-12-21 | Problem A is not "fixed" by tuning | The brief forbids altering rules to improve results | |
| 9 | 2026-12-21 | Standard library only for storage and sign-in (sqlite3, scrypt, secrets) | No new dependency to install or audit | |
| 10 | 2026-12-21 | No citizen contact details, no photos are stored | Smallest privacy risk; photo upload needs scanning and size/type checks that are not built | A real deployment needs follow-up contact |
| 11 | 2026-12-21 | No demo password in the repository; it comes from `PRITHVI_DEMO_PASSWORD` or is generated and printed once | "No secrets committed" | |
| 12 | 2026-12-21 | Reports never change the simulation; they only add a line to the officer's priority points | A few unverified reports must not move a model score | A verified-reports validation study |
| 13 | 2026-12-21 | A citizen picks a place by tapping the map, using device location, or choosing a street; the screen shows the nearest street, not a zone code | Works with a keyboard and a screen reader (the street list), and means something to a resident | |
| 14 | 2026-12-21 | The officer token is kept in `sessionStorage` | Closing the tab signs the officer out | A "stay signed in" need |
| 15 | 2026-12-21 | Officer screens show whether a note is private or shown to the resident | Prevents an officer exposing a note by accident | |
| 16 | 2026-12-21 | A package comparison re-runs the flood solver for "do nothing" and for every package, with the same rain, ground and sea; only drains and pumps differ | The quick budget estimate holds one run's water fixed and cannot show water moving; this can | Runs are slow (seconds each); real costs replace the placeholders |
| 17 | 2026-12-21 | The order in which blocked drains are cleared is worked out from the scenario's quick score only, never from a finished run | Found in the browser: when the screen's own run finished, the plan's list shrank from 13 to 4 drains and silently changed what every package meant | |
| 18 | 2026-12-21 | Comparison runs happen in their own background workers (at most 3, never all cores) and their state lives in a store, not the card | The main run and playback stay untouched; leaving the tab does not lose or stop a comparison; Cancel stops it | |
| 19 | 2026-12-21 | Results carry a run key (scenario, packages, costs, drain order); if it changes, the table is greyed and says "earlier settings" and Apply is disabled | A stale table must never be applied as if current | |
