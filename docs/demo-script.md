# Demo script: 3 minutes (IBM round)

The story: live forecast, then the agent's morning check, then a Telugu question answered by Granite, then a drain
sensor reporting "blocked" and the map changing. Record at 1080p at https://prithvi-ai-psi.vercel.app, with a
terminal visible for the sensor step.

**Before recording (10 minutes before):**
1. Open https://prithvi-ai-api.onrender.com/health so the free API wakes up, then reload the site and check the
   header says **API online**.
2. Check `https://prithvi-ai-api.onrender.com/api/v1/ai/status` shows `"provider": "ibm-watsonx"`. If it shows
   `"local"`, the watsonx keys aren't set on Render: the demo still works, but the badges will honestly say
   *offline*. Then say "offline" in the voice-over instead of "Granite".
3. Run the agent once off camera (Agent tab), so the forecast is cached and the first Granite call is warm.
4. In a terminal: `export SENSOR_TOKEN=<the value set on Render>` and have this command ready, not yet run:
   `python3 scripts/fake_sensor.py --api https://prithvi-ai-api.onrender.com --inlet inlet_52 --pattern block --count 3 --interval 3`

| Time | On screen | Say |
|---|---|---|
| 0:00 | 3D twin of central Kakinada | "Kakinada waterlogs in almost every heavy rain. Before each storm a ward officer has to decide which drains to clear first. PRITHVI AI is a street-level digital twin built for that decision. Kakinada is our pilot; the design works for any town in Andhra Pradesh." |
| 0:15 | Tick **Live mode** | "This is the live ECMWF ensemble forecast: 51 versions of the next 24 hours, shown as low, likely and high rain. It's a planning scenario, not an IMD warning." |
| 0:30 | **Agent** tab → **Run morning check** | "Every morning the Flood Ops agent does the check for the officer. IBM Granite on watsonx.ai decides each step by tool calling." |
| 0:45 | The step trace fills in; point at the badge **Agent: IBM Granite tool-calling** | "It reads the forecast, runs our flood model once, picks the top streets with the reason, writes a short ward brief, and logs an alert. The alert is a demo log: no SMS is sent. If the forecast is dry, the agent says so and runs a labelled what-if storm." |
| 1:10 | The brief; click a top-zone chip (opens the zone) | "Each line is a street, why it's at risk, which drains to clear and which hospital access to check, written only from the tool outputs." |
| 1:25 | Switch language to **తెలుగు** → **Assistant** tab → type: *డ్రైనేజీ కాలువల పూడికతీత ఎప్పటిలోగా పూర్తి చేయాలి?* | "Officers can ask in Telugu. Granite answers only from our documents (NDMA guidelines, the CPHEEO manual, IMD rainfall categories) and cites them." |
| 1:45 | The Telugu answer; point at **Answered by IBM Granite on watsonx.ai (RAG, cited)** and the [1] source link | "Every answer shows its sources. Safety questions like 'should I evacuate' never reach the model; they point to IMD, NDMA and the district administration." |
| 2:00 | **2D Map** + **Drains** tab (Live drain sensors card); run the terminal command | "Now the future: a low-cost ESP32 ultrasonic sensor at a drain inlet. Here we simulate it from a laptop. The water level rises…" |
| 2:20 | Sensor ring turns **red**; inlet blocks; zones around it change colour | "…and the moment it reports standing water, that inlet is treated as blocked, the flood model reruns and the street around it moves up the list. Live drain status instead of guesses." |
| 2:40 | Back to the 3D twin | "What runs on IBM: Granite for answers, briefs and the agent's decisions. Everything falls back to offline code when there's no connection. We've also prepared the same tools for watsonx Orchestrate. And we're honest: our replay check against past floods still misses, and we show that in the app." |
| 2:55 | End | "PRITHVI AI: from the forecast to a street-level plan. Thank you." |

Fallbacks:
- API asleep or slow: skip the agent step and say "the agent runs on our API; here is the offline twin".
- No watsonx keys: the badges say *offline plan* / *Offline extractive answer*. Say that, don't claim Granite. The
  Telugu question then gets no answer (the offline assistant reads English only), so ask the English question
  "When should drain desilting be finished?" instead.
- Sensor step fails (401 = token mismatch, 503 = `SENSOR_TOKEN` not set on Render): show the ESP32 sketch in
  `hardware/esp32_drain_sensor/` instead.

---

## Long version (4:30, HackWithAditya Level 1)

Record at 1080p, browser full screen, at https://prithvi-ai-psi.vercel.app. Before recording: open the site once so
the API wakes up ("API online"), then reload. Speak slowly; every line below is the voice-over.

| Time | On screen | Say |
|---|---|---|
| 0:00 | The 3D twin | "Kakinada waterlogs in almost every heavy rain: Main Road, Temple Street, whole colonies, three times this year. Before each storm, the municipality must decide which drains to clear and where to send pumps and people. PRITHVI AI is a digital twin of central Kakinada built for that decision." |
| 0:25 | Rotate the 3D view; open *Data & limits* briefly | "It is built from open data: OpenStreetMap buildings and roads, Copernicus terrain, and 56 drain points. Every layer shows its source and limits." |
| 0:45 | Tick **Live mode** | "This is the real ECMWF ensemble forecast: 51 versions of the next 24 hours, shown as low, likely and high rain. It also loads today's ground wetness and tide." |
| 1:10 | Click preset **Very heavy**; press play | "Now a heavier storm. The shallow-water model runs in the browser: water collects in low streets hour by hour." |
| 1:35 | Move the **Sea above normal** slider to 1.5 m | "Kakinada is coastal: when the tide is high, drains cannot empty. Watch more zones turn red." |
| 1:55 | **Priority** tab | "Zones are ranked by risk and by who is affected, named after the nearest street. 'Sure' means the zone is flagged even with less rain and fewer blocked drains; 'maybe' only in the worse case." |
| 2:20 | **Officer brief** → switch to Telugu → close | "One click gives a printable brief, in Telugu or English: where to go, which drains to clear first, where a pump helps. It can be copied for WhatsApp." |
| 2:50 | **Drains** tab → scroll to *What money buys* → move the slider | "And what money buys: the cheapest actions first, and how many risky zones each rupee removes." |
| 3:15 | **Replay** tab → 3 Nov 2026 → run the rain that fell | "Most tools stop here. We check ourselves. This replays Cyclone Murasu's day with the rain that actually fell and compares with news reports." |
| 3:40 | The 0 of 4 result | "Today it misses: the flagged zones are half a kilometre or more away. We show that openly. The likely cause is the 90-metre terrain, and the 30-metre upgrade is ready to test in the hackathon. Officers can also log field reports here, and the check counts them." |
| 4:05 | **Copy link to this scenario**; open the **Assistant**, ask "What does sure mean?" | "Any scenario can be shared as a link, and the assistant answers only from our documents, with sources." |
| 4:20 | Back to the 3D view | "PRITHVI AI: from the forecast to a street-level plan, honest about what it knows. Thank you." |

Fallback if Live mode or the API is slow: skip 0:45 and say "Live mode loads the forecast; here is a preset storm".
