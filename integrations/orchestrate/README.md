# PRITHVI AI tools for IBM watsonx Orchestrate

This folder lets you run the PRITHVI AI Flood Ops agent inside **IBM watsonx Orchestrate**, using the PRITHVI AI API as its tools.

> **Status: prepared, not yet imported.** We checked both files with IBM's own Orchestrate ADK (`ibm-watsonx-orchestrate` 2.20.0): the ADK's OpenAPI tool parser reads all five tools, and the `AgentSpec` model accepts `agent.yaml`. We have **not** imported them into an Orchestrate instance or run the agent there yet. The PRITHVI AI web app does not use Orchestrate. Its own agent (`backend/services/agent.py`) uses IBM Granite tool calling on watsonx.ai directly. Update this note only after a real import and run.

## Files

| File | What it is |
|---|---|
| `openapi.yaml` | OpenAPI 3.0 spec of the agent's tools, pointing at the live API `https://prithvi-ai-api.onrender.com` |
| `agent.yaml` | Orchestrate agent definition (ADK spec v1, `kind: native`, LLM `watsonx/ibm/granite-4-h-small`) |

## Tools

| Tool (operationId) | API call | Notes |
|---|---|---|
| `get_forecast` | `GET /api/v1/areas/{area_id}/forecast?hours=24` | ECMWF ensemble via Open-Meteo, as low / likely / high storms. A scenario input, not an official forecast |
| `run_scenario` | `POST /api/v1/scenarios` | `simulate=true` runs the flood solver (≤ 12 h of rain, one run at a time, 429 if busy) |
| `top_zones` | `GET /api/v1/scenarios/{sid}/top_zones?n=5` | Street, facilities, blocked proxy inlets and the main reason |
| `notify` | `POST /api/v1/agent/notify` | **Demo only**: writes to the in-app alert log. No SMS or message is sent |
| `morning_check` | `POST /api/v1/agent/run` | The whole check in one call (the app's own agent) |

A test (`backend/tests/test_agent.py::test_orchestrate_openapi_spec_matches_the_api`) fails if a path or method in `openapi.yaml` is not a real API route.

## Import into watsonx Orchestrate

You need a watsonx Orchestrate instance (IBM Cloud, or the free trial) and Python 3.11+.

```
pip install ibm-watsonx-orchestrate
orchestrate env add -n prithvi -u <your Orchestrate service instance URL>
orchestrate env activate prithvi --api-key <your Orchestrate API key>
cd integrations/orchestrate
orchestrate tools import -k openapi -f openapi.yaml
orchestrate agents import -f agent.yaml
orchestrate agents list
```

Then open the Orchestrate chat, pick **PRITHVI AI Flood Ops** and ask, for example: *"Run the morning check for the pilot ward."*

Notes:
- The API has no authentication, so no Orchestrate connection is needed. To point at another deployment, change `servers[0].url` in `openapi.yaml`.
- The free Render API sleeps when idle. The first call can take about a minute, so open https://prithvi-ai-api.onrender.com/health first.
- If your region doesn't offer `ibm/granite-4-h-small`, list the models with `orchestrate models list` and change `llm:` in `agent.yaml`.
- Keep the API keys in Orchestrate's environment. Never commit them.

## Honesty rules the agent follows

- Scores are indicative planning indices and the flood simulation is uncalibrated. Neither is a forecast or a probability.
- No evacuation or personal-safety advice; point to IMD, NDMA and the district administration.
- `notify` is a demo log. The agent must never claim that an SMS or message was sent.
