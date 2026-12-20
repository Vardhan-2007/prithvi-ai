# Limitations (also shown in the app: "Data & limits" tab)

1. The index is a relative score — not a flood probability and not a depth.
2. Rainfall is either a user-defined scenario or, in Live mode, a model forecast (ECMWF ensemble via Open-Meteo). Either way it is applied uniformly over the pilot: the whole area sits inside one ~25 km forecast grid cell. A forecast-driven scenario is still not an official forecast or warning, and thunderstorm timing and location are uncertain. No event calibration.
3. Drain inlets are proxies; blockage is a sensitivity assumption. No drainage inventory was available.
4. Terrain is a ~90 m surface model (a 30 m GLO-30 upgrade with a before/after replay check is built: `make upgrade-check`) (includes buildings/trees); sub-metre relief, kerbs and culverts are unresolved. OSM is incomplete here; many building heights are proxies.
5. The 3D water comes from an uncalibrated simplified solver. No accuracy is claimed.
6. Telugu text is a first draft and needs review by a Telugu speaker. The assistant answers in English source wording.
7. Not an alert system, not an evacuation tool, not a substitute for IMD / NDMA / local authorities.
8. Validation so far: replaying three reported storm days gave 0 of 4 reports matched (`docs/validation.md`). Wet-ground and tide effects, low/high case brackets and costs are assumptions (`docs/methodology.md`).
