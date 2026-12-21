# AI disclosure

This file says plainly which AI tools helped **build** PRITHVI AI, and which AI runs **inside** the product.
Hackathon rules allow coding assistants and AI APIs when they are disclosed, and accept only code the team can explain.

## AI tools used to build the project

| Tool | Used for |
|---|---|
| **Claude (Anthropic), as a coding assistant (Claude Code)** | Drafting and reviewing code, tests and documentation; researching data sources (Open-Meteo, Copernicus, OSM) and news reports of past waterlogging; checking the deployed site in a browser. Earlier commits carry a `Co-Authored-By: Claude` line. On the `feature/ibm-watsonx` branch the owner asked for no trailer, so this file is the record: Claude Code wrote the first drafts of the watsonx.ai client, the Granite RAG assistant, the Flood Ops agent, the Orchestrate tool spec, the sensor API, the ESP32 sketch and these docs. The team ran, reviewed and committed each feature. |
| **IBM Bob** | `[TEAM: fill in only if you used IBM Bob, and say for which files or tasks. Delete this row if you did not use it.]` |

## AI inside the product

| Part | What it is |
|---|---|
| **Flood solver, risk index, routing, sure/maybe, money plan, priority** | Ordinary deterministic code. Formulas are in `docs/methodology.md`. No machine learning. |
| **Evidence assistant** | Retrieval first: BM25 keyword search over the project's own documents (`ai-engine/rag`). **When IBM watsonx.ai keys are set on the server**, IBM Granite writes the answer from the retrieved sources only, with citations checked after generation (`backend/services/assistant.py`). Safety and off-topic questions are refused before any model call. Without keys, or if watsonx fails, the answer is extracted directly from the documents. The UI says which one answered. |
| **Flood Ops agent** | **With keys**, IBM Granite chooses each tool call (forecast, scenario, top zones, brief, demo alert) and writes the ward brief from the tool outputs only. **Without keys**, a fixed plan runs the same tools and a template writes the brief. The UI badge says which one ran. `notify` is a demo log: nothing is sent. |
| **Telugu** | UI strings are a team-tooling first draft. Granite's Telugu answers and briefs are machine-generated and labelled as such. Both need review by a Telugu speaker before official use. |

Details and status of every IBM part: `docs/ibm-integration.md`.

## What the team did

- Chose the problem, the area (central Kakinada) and the users; decided what to build and in what order.
- Ran, read and reviewed every change on their own machines before committing; ran the full test suite (`make test`) before every push.
- Found the real-world reports used for validation, judged which ones fall inside the pilot, and ran the replays.
- Owns the honest reporting of what doesn't work (0 validation hits so far, see `docs/validation.md`; the Orchestrate import and a live watsonx run are still to be done).

## How we make sure we can explain it

- `docs/viva-prep.md`: the questions we expect, with short answers and the file each answer comes from. Every member practises it.
- Every formula is in `docs/methodology.md`; every data layer's source and limits are in the app (*Data & limits*).
- Two independent implementations (TypeScript in the browser, Python on the server) are checked against each other by tests, so a wrong line in either one fails the build.
- Every IBM path has a mocked test, including its fallback (`backend/tests/test_watsonx.py`, `test_assistant_granite.py`, `test_agent.py`).

## External code and data

Only open-source libraries from npm and PyPI (listed in `frontend/package.json` and `backend/requirements.txt`) and
open data with attribution (`NOTICE.md`, *Data & limits*). IBM watsonx.ai is called over its public REST API; no IBM
SDK code is copied or bundled. No code copied from other projects.
