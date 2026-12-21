# Progress

## 2026-12-21: Milestone 1 (nothing committed yet)
- Branch `feature/innovision-ap-prithvi-2.0` created from `feature/gov-ui`.
- Audit documents 01–04 written.
- Problems B, C, D, F fixed with tests; A and E reproduced/measured by arithmetic but **not** fixed.
- Not started: citizen portal, authentication, database, municipal workflow, ML, pitch package, team documents 05–20, jury review.

## 2026-12-21: Milestone 2, backend (nothing committed yet)
- SQLite storage with numbered migrations (`backend/civic/migrations/0001_init.sql`).
- Citizen API: submit a report (reference number, safe to retry), track by reference, community view (no references, no free text, zone-centre positions).
- Municipal desk API: sign-in (scrypt, lock-out, 8 h sessions), report list with a readable priority points list, status workflow with roles (officer, supervisor), full event history.
- Demo organisation and synthetic reports: `python -m civic.seed` (run from `backend/`); marked as demo everywhere.
- 35 new tests. **No screens yet**: the citizen portal and officer desk in the web app are the next step.

## 2026-12-21: Milestone 3, screens (nothing committed yet)
- Citizen portal (`frontend/src/civic/`): report form (tap the map / device location / street list), reference number, tracking, nearby reports, offline queue, English and Telugu. Home page has a "Report waterlogging" button; the header has "Report water" and "Officer desk".
- Officer desk: sign-in, demo banner, report list with map, detail with the priority points list, status actions by role, history with private/public notes.
- Added `GET /api/v1/desk/reports/{ref}` (full history for officers).
- 23 new web tests (offline queue, coordinates, nearest street, translations).
- Not done: deployment of the new API (needs three environment variables on the host), Lighthouse, real-phone test, Telugu review, photo reports, notifications, linking verified reports into the simulation view.

## 2026-12-21: Milestone 4, reports linked into the simulator (nothing committed yet)
- 2D map layer for resident reports: filled dark circle = checked by an officer, hollow orange ring = not yet checked; hover text gives kind, depth, status, label, age and "demo data". Toggle in the layers list.
- Overview card "Resident reports and this scenario": counts, how many sit in squares the scenario flags, and an explicit "this is not a test of the model" line.
- Reports load when the working screen opens and every minute; newest answer wins; a failed refresh keeps the old list and says so.
- 12 new web tests (counts, positions, race, failure, "never changes the scenario").
- Not done: reports in the 3D view; a real validation use of verified reports (needs far more than a handful).

## 2026-12-21: Milestone 5, intervention comparison by re-simulation (nothing committed yet)
- Officer builds up to three packages (clear N blocked drains, put out the temporary pumps). "Do nothing" and each package are re-run through the flood solver and scored the same way the screen scores its own run. The table shows cost (placeholder), flagged zones, area at 15 cm or deeper, deepest water, mean index, open drains, road km and facilities in flagged squares, what the quick estimate had said, and flagged zones removed per Rs 1 lakh. A package that makes things worse says "worse".
- New code: `scenarios/engine/rerun.ts` (inputs, rounding and final scoring shared with the screen's run), `interventions.ts` (packages, costs, rows, run key), `maps/twin3d/sim/floodBatch.ts`, `floodBatchWorker.ts`, `batchRunner.ts` (workers, cancel), `dashboard/risk/interventionRuns.ts` (store), `InterventionCard.tsx` (in the Drains tab under the budget card), en and te strings.
- `store.restart` now uses the same `simInputs`, and `scenarioStorm` moved to `storm.ts`, so the comparison cannot drift from the screen's run (a test proves identical peaks).
- Not done: packages of other kinds (blockage reduction, temporary storage), real unit costs, a 72-hour comparison (time and memory not measured).
