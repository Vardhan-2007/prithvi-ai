# 01. Repository audit (21 December 2026)

Audit of `Vardhan-2007/prithvi-ai` before any Innovision AP work. Everything here was read or run in this session;
anything not checked is marked **not checked**.

## Starting point
- Branch the work started from: `feature/gov-ui` at `58bfe33` (pull request 7 to `main`, **not merged** when the audit was written).
- Working branch for Innovision AP: `feature/innovision-ap-prithvi-2.0` (local; created from `58bfe33`). Nothing pushed.
- `main` is `441d651` (25 Nov 2026). The HackWithAditya 2026 work lives on `feature/gov-ui` and is untouched by this branch's history.
- Working tree was clean when the branch was created.

## What the project is
A browser-based flood-risk digital twin of 1.6 × 1.7 km of central Kakinada. A rainfall scenario goes in; a shallow-water
solver shows water spreading; an explainable index ranks zones; officers get lists, briefs and plans.
It is an **experimental planning and visualisation prototype**, not a forecast (CLAUDE.md rule 1).

## Architecture as found
| Part | Where | Notes |
|---|---|---|
| Web app | `frontend/` React 18, TypeScript, Vite, Three.js, MapLibre, Zustand | The whole product runs in the browser. 93 source files. |
| Flood solver (web) | `frontend/src/maps/twin3d/sim/floodSolver.ts` + Web Worker | Virtual-pipe shallow-water model on a 12.5 m grid |
| Flood solver (Python) | `backend/simulation/virtual_pipe.py` | Must stay identical to the web one (parity test) |
| Risk index (web) | `frontend/src/scenarios/engine/risk.ts` | Must stay identical to `ai-engine/risk_scoring/engine.py` (parity test) |
| Assistant | `ai-engine/rag/` and `frontend/src/dashboard/assistant/localRetrieval.ts` | BM25 retrieval over curated documents; no generative model |
| Optional IBM Granite note | `backend/services/granite.py`, `AiDraftCard.tsx` | Off without a key; never tested against real watsonx.ai |
| API | `backend/` FastAPI, 15 routes | In-memory scenarios; **no database, no users, no authentication** |
| GIS pipeline | `gis-engine/` | Builds `data/processed/pilot_kakinada_01.json` from OSM and Copernicus |
| Storage | `backend/models/schema.sql` | An unused PostGIS draft. Nothing reads it. |
| Hosting | Vercel (web, from `main`), Render (API, Docker) | Free tiers; the API sleeps when idle |

## Dataset (read from `data/processed/pilot_kakinada_01.json`, not assumed)
| Item | Value |
|---|---|
| Area | `pilot_kakinada_01`, bbox 82.232–82.247 E, 16.944–16.959 N, 1600 × 1662.5 m |
| Grid | 128 × 133 cells of 12.5 m (17,024 cells) |
| Scoring zones | 272 |
| Buildings / roads / road nodes | 472 / 250 / 823 |
| Facilities | 23 |
| Drain inlets | 56, **proxies** (no open drain map exists) |
| Generated | 2026-11-21 |
| Source heights | Copernicus GLO-90, about 90 m (a 30 m candidate was tested; see `13-validation-report.md`) |
| Validation reports | 19 news reports in `data/validation/observed_waterlogging.json`, 7 inside the pilot |

These match the numbers in the brief (272 / 56 / 23 / 472 / 250).

## Baseline tests and build (21 December 2026, before any change on this branch)
| Check | Result |
|---|---|
| Python `python -m pytest -q` | 132 passed, 1 skipped, 5 warnings (86 s) |
| Web typecheck `tsc --noEmit` | no errors |
| Web tests `vitest run` | 20 files, 157 tests passed |
| Web build `npm run build` | succeeds (ran 20 December on the same code) |
| GitHub CI on `58bfe33` | both jobs (Python; Frontend) passed |

## Discrepancies found between documents and code
1. `CLAUDE.md` still says "73 Python tests + 69 web tests"; the real numbers are 132 and 157. (Not edited: CLAUDE.md needs the owner's permission.)
2. `backend/models/schema.sql` says "optional PostGIS schema"; it is not used anywhere.
3. `docs/demo-script.md` was written for the screens before the Home page; updated on 21 December.
4. `SUBMISSION.md` said "safe routes"; the app says its routes are not certified safe. Fixed on 20 December.
5. The brief says the 72-hour snapshot memory "may be about 146 MiB". Checked: **correct** (see `03-gap-analysis.md`, problem E).

## Not checked in this audit
- Accessibility with a screen reader; Lighthouse scores (never run).
- Telugu text quality (needs a native reader).
- Behaviour on a real phone or a projector (only checked in a desktop browser).
- Real IBM watsonx.ai calls.
