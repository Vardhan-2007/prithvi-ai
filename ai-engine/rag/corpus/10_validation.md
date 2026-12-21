---
id: doc-validation
title: How PRITHVI AI is checked against real flooding
publisher: PRITHVI AI team (project documentation)
url: docs/validation.md
kind: project
---
How accurate is the PRITHVI AI model? It has not been shown to be accurate: validated against real floods reported in the news, it scored 0 hits. In replays of 28 June, 2 November and 3 November 2026 it matched none of the reported waterlogged streets inside the pilot (0 of 3, 0 of 4 and 0 of 4), so do not rely on it to say where water will collect. Do not trust its results as a correct or reliable prediction; it was tested only on these few news reports, and the validation page gives the details.

The Replay tab replays a past day's storm through the flood model and compares the result with waterlogging that was actually reported, such as news reports with a location. This is the project's check of accuracy against the real world, separate from its internal consistency tests.

For a chosen date, PRITHVI loads two rain series: the forecast issued the day before, from the Open-Meteo Previous Runs archive (available from January 2024), and the rain that fell, from the ECMWF and ERA5 reanalysis archive. Both are model products, not rain-gauge records.

A reported spot counts as a hit if a zone flagged Higher or Highest by the final score lies within 150 metres of it. Flagged zones with no report nearby are not called false alarms, because a missing news report does not mean there was no flooding.

The team chooses the event and collects the reports before looking at the model output, and reports the result whatever it shows. The results table is in docs/validation.md.
