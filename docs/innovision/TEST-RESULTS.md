# Test results (real runs only)

| Date | What | Result |
|---|---|---|
| 2026-12-21, before changes (58bfe33) | Python tests | 132 passed, 1 skipped |
| 2026-12-21, before changes | Web tests / typecheck | 157 passed / clean |
| 2026-12-21, after Problems B, C, D, F | Typecheck `tsc --noEmit` | clean |
| 2026-12-21, after | Web tests `vitest run` | **23 files, 190 tests passed** |
| 2026-12-21, after | Web build `npm run build` | built (re-run after the Scenario A/B screen) |
| 2026-12-21 | Mutation check: removing the forecast guard / the conditions guard / the baseline stage rule | each made the matching tests fail (1, 2, 1 failures), then restored |
| 2026-12-21 | Browser: replay 3 Nov, change rain by hand | source became `manual` (from the replay); the screen says it is no longer a replay |
| 2026-12-21 | Browser: save A, change drains and pumps, wait for B | table lists "blockage 25 % → 5 %" and "pumps off → on", 15 → 10 flagged zones, 42 → 53 open drain points; then changing the rain shows the warning that differences cannot be credited to drains or pumps |

| 2026-12-21 | Python, whole repo `python -m pytest -q` after adding the civic backend | **167 passed, 1 skipped** (132 before, plus 35 new in `backend/tests/test_civic.py`) |
| 2026-12-21 | A first run of the new tests had 2 failures (sign-in read the clock through a copy the tests could not move); fixed in `civic/auth.py`, re-run green | |

| 2026-12-21 | After the screens: typecheck clean; web tests **26 files, 213 passed**; build OK; whole-repo Python **168 passed, 1 skipped** | |
| 2026-12-21 | Browser, real API (local, temporary database), 360 px: no sideways scroll; tapped the map and a pin appeared; chose a street ("about 0 m from Beach Road"); filed a report and received a reference | |
| 2026-12-21 | Browser: wrong password refused with the same message; signed in as the demo officer; the list showed 15 reports with priority points; a resident note containing `<b>` tags was shown as text; "Mark as checked" with a note shown to the resident saved | |
| 2026-12-21 | Browser: the resident's Track tab showed the status and the public note but no officer name; the Nearby reports tab showed no reference numbers | |
| 2026-12-21 | Browser: stopped the API, filed a report, saw "saved on this device"; restarted the API, pressed Send now; the report was delivered, the queue emptied and the reference stored | |
| 2026-12-21 | Browser: Telugu interface renders (font present); header does not overlap at 1280 px in English or Telugu | |
| 2026-12-21 | Milestone 4: typecheck clean; web tests **27 files, 225 passed**; build OK | |
| 2026-12-21 | Browser, real API: 16 reports loaded, 16 pins on the 2D map, legend shows both kinds, the card read "16 reports: 6 checked, 10 not yet checked; 1 in a flagged square"; the first screenshot of the map was blank only because the pane was hidden (fixed by `resize()`; not an app bug) | |

## Not run
Lighthouse and any automated accessibility audit (never run), screen-reader test, a real phone, Telugu review by a native reader, the live Vercel/Render copy (the new API is not deployed), supervisor-only actions in the browser (covered by backend tests only), memory measurement for a 72-hour run.
| 2026-12-21 | Milestone 5: typecheck clean; web tests **28 files, 238 passed**; build OK (batch worker bundled) | |
| 2026-12-21 | Test: the background-run path gives exactly the same peak depths and zone indices as the screen's snapshot path (2 h storm, 5 h run) | |
| 2026-12-21 | Test: all drains cleared plus pumps never leaves more flagged squares or more flooded area than doing nothing (this storm); a made-worse package is reported "worse" with no per-lakh figure | |
| 2026-12-21 | Browser, 6 h default storm, 3 workers: 4 runs finished in about 12 s; do nothing 15 flagged zones, 11.97 ha; A (5 drains, Rs 75k) 14, 11.50 ha; B (pumps, Rs 2.4 lakh) 11, 11.64 ha; C (10 drains + pumps, Rs 3.9 lakh) 10, 10.58 ha. Quick estimate had said 14 / 12 / 10 | These are model results on assumed drains and placeholder costs |
| 2026-12-21 | Browser: leaving the tab during a run kept it going (61% on return) and the results appeared; a bug was found (drain list shrank 13 to 4 after the screen's run ended, results went "stale"), fixed (decision 17), re-checked: 14 blocked listed, results stay current | |
