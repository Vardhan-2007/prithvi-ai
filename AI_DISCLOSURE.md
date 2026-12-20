# AI-tool disclosure

HackWithAditya allows coding assistants and AI APIs when they are disclosed, and accepts only code the team can explain.
This file says plainly what was used and how.

## Tools used

| Tool | Used for |
|---|---|
| **Claude (Anthropic), as a coding assistant** | Drafting and reviewing code, tests and documentation; researching data sources (Open-Meteo, Copernicus, OSM) and news reports of past waterlogging; checking the deployed site in a browser. Some commits made with this help carry a `Co-Authored-By: Claude` line; others do not, so a commit without the line was not necessarily written without AI help. |
| **IBM Granite (watsonx.ai), inside the product, optional** | One feature only: the *AI draft note* in the Control Room, which rewords the simulation's figures into a short note for ward staff. It is off unless the server has an IBM key, is labelled as AI-written, changes no score or map, and is shown only if every number in it is in the facts sent and it gives no evacuation advice (`backend/services/briefing.py`). Names and wording are **not** checked automatically. |
| **No AI inside the product's results** | The flood solver, risk index, routing, low/high case brackets and money plan are ordinary deterministic code (formulas in `docs/methodology.md`). The in-app **assistant is not an LLM**: it is keyword (BM25) retrieval over the project's own documents with citations, and it refuses off-topic questions (`ai-engine/rag`). |

## What the team did

- Chose the problem, the area (central Kakinada) and the users; decided what to build and in what order.
- Ran, read and reviewed every change on their own machines before committing; ran the full test suite (`make test`) before every push.
- Found the real-world reports used for validation, judged which ones fall inside the pilot, and ran the replays.
- Owns the honest reporting of what does not work (0 validation hits so far; `docs/validation.md`).

## How we make sure we can explain it

- `docs/viva-prep.md`: the questions we expect, with short answers and the file each answer comes from. Every member practises it.
- Every formula is in `docs/methodology.md`; every data layer's source and limits are in the app (*Data & limits*).
- Two independent implementations (TypeScript in the browser, Python on the server) are checked against each other by tests, so a wrong line in either one fails the build.

## External code and data

Only open-source libraries from npm and PyPI (listed in `frontend/package.json` and `backend/requirements.txt`) and
open data with attribution (`NOTICE.md`, *Data & limits*). No code copied from other projects.
