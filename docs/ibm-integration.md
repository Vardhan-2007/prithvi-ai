# IBM integration: watsonx.ai Granite, agent tools, Orchestrate and sensors

This page lists what runs on IBM, what falls back to local code, and what's only planned. The app works with
**no IBM keys at all** (judges' laptop, Render free tier): every IBM path falls back to the earlier behaviour and
the UI says which one answered.

## Architecture

```mermaid
flowchart LR
    subgraph Browser["Frontend (React, Vercel)"]
        UI["3D twin · 2D map · tabs"]
        AT["Assistant tab<br/>badge: Granite RAG / offline"]
        AG["Agent tab<br/>step trace · brief · demo alert log"]
        LR["in-browser BM25<br/>(API offline)"]
        SM["sensor markers<br/>(poll every 10 s)"]
    end

    subgraph API["FastAPI (Render)"]
        AQ["/assistant/query"]
        AR["/agent/run"]
        BM["BM25 retrieval<br/>ai-engine/rag (15 docs)"]
        GU["guards before any LLM call:<br/>SAFETY_RE · abstain gate"]
        WX["services/watsonx.py<br/>IAM token cache"]
        AGT["services/agent.py<br/>max 6 steps · 1 solver run"]
        TOOLS["tools: get_forecast · run_scenario ·<br/>top_zones · write_brief · notify (demo)"]
        SIM["flood solver + risk index"]
        SEN["/sensors · services/sensors.py"]
    end

    subgraph IBM["IBM Cloud"]
        IAM["IAM token service"]
        GR["watsonx.ai<br/>IBM Granite (ibm/granite-4-h-small)<br/>chat + tool calling"]
        ORC["watsonx Orchestrate<br/>(prepared, not yet imported)"]
    end

    ESP["ESP32 + HC-SR04<br/>or scripts/fake_sensor.py"]
    OM[("Open-Meteo<br/>ECMWF ensemble")]

    AT --> AQ --> GU --> BM
    BM -->|top-4 sources| WX
    AT -. API down .-> LR
    AG --> AR --> AGT --> TOOLS
    TOOLS --> SIM
    TOOLS --> OM
    AGT -->|tool_calls / brief| WX
    WX --> IAM
    WX --> GR
    ESP -->|X-Sensor-Token| SEN
    SEN -->|blocked inlets| SIM
    SM --> SEN
    ORC -. OpenAPI tools .-> API
```

## What runs where

| Part | With IBM keys on the server | Without keys / if IBM fails | Status |
|---|---|---|---|
| Evidence assistant | BM25 picks the top-4 sources and **IBM Granite on watsonx.ai** writes a cited answer (English or Telugu). Citation numbers that aren't real sources are dropped. With no valid citation left, it falls back. | Extractive BM25 answer, the same as before (`mode: "extractive"`) | Built and tested with a mocked watsonx. Not yet run against a live watsonx project. |
| Safety and off-topic questions | Refused **before** any Granite call (`SAFETY_RE`, Telugu keywords, abstain gate) | Same | Built and tested |
| Telugu questions | Granite translates the question to English for retrieval, then answers in Telugu | The extractive answer can't read Telugu text and abstains | Built and tested (mocked) |
| Flood Ops agent | **Granite tool calling** picks each step and writes the ward brief | Fixed offline plan runs the same tools, with a template brief (English/Telugu) | Built and tested. The offline plan has also been run end to end. |
| `notify` | Writes to an in-memory alert log | Same | **Demo only.** No SMS, WhatsApp or e-mail is ever sent. |
| watsonx Orchestrate | `integrations/orchestrate/`: OpenAPI tool spec + agent YAML, both checked with IBM's ADK (v2.20.0) parser | n/a | **Prepared, not imported.** The app doesn't use Orchestrate. |
| IoT drain sensor | n/a (not an IBM service) | Ingest is off unless `SENSOR_TOKEN` is set | Prototype. ESP32 sketch written but not yet compiled or bench-tested. `fake_sensor.py` tested against the API. |
| IBM Bob | Coding assistant during development, if the team used it | n/a | See `AI_DISCLOSURE.md` |

`GET /api/v1/ai/status` returns `{provider: "ibm-watsonx" | "local", model_id}`. It never returns a key.

## Configuration (backend env vars only)

| Variable | Needed for | Default |
|---|---|---|
| `WATSONX_APIKEY` | Granite (assistant + agent) | unset → local engines |
| `WATSONX_PROJECT_ID` (or `WATSONX_SPACE_ID`) | Granite | unset → local engines |
| `WATSONX_URL` | region of the project | `https://us-south.ml.cloud.ibm.com` |
| `WATSONX_MODEL_ID` | chat model | `ibm/granite-4-h-small` |
| `WATSONX_API_VERSION` | API version date | `2024-03-14` |
| `SENSOR_TOKEN` | sensor ingest | unset → `POST /sensors/reading` returns 503 |
| `SENSOR_BLOCKED_CM` / `SENSOR_STALE_MIN` | sensor rule | `20` cm / `30` min (assumptions) |

Keys never go in the repo or the frontend. `render.yaml` lists these variables with `sync: false`, so their values
are entered in the Render dashboard.

## How the IBM calls were checked

- IAM token request: IBM's IAM Identity API reference (`POST https://iam.cloud.ibm.com/identity/token`, form
  `grant_type=urn:ibm:params:oauth:grant-type:apikey&apikey=…`, response `access_token`, `expires_in`).
- Chat request body: IBM's `ibm-watsonx-ai` Python SDK (1.9.2) payload builder and the watsonx.ai API reference
  (`model_id`, `messages`, `project_id`/`space_id`, `tools`, `tool_choice_option`; response
  `choices[0].message.content` / `tool_calls[].function.arguments` as a JSON string). An unauthenticated probe of
  `POST /ml/v1/text/chat` returned 401 (the endpoint exists).
- Model: `GET /ml/v1/foundation_model_specs?filters=function_text_chat` in us-south listed `ibm/granite-4-h-small` as
  the available Granite chat model (December 2026).
- Tool results go back to Granite as plain user text, **not** `role: "tool"` messages, because IBM's docs and SDK
  don't document that wire format.
- Orchestrate files: parsed with the `ibm-watsonx-orchestrate` 2.20.0 ADK (`create_openapi_json_tools_from_content`,
  `AgentSpec`).

## Planned (not built)

- Import the tools and agent into a watsonx Orchestrate instance and run the morning check there.
- Real alert delivery (SMS / WhatsApp) through an approved government gateway, with opt-in and audit.
- Per-device keys and TLS certificate pinning for sensors; persistent storage of readings.
- A human-reviewed Telugu glossary for Granite's Telugu answers.
