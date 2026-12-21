# What to build next, seen as a government app

Written 20 December 2026, the day before the hackathon. Plain words on purpose.

## The idea in one minute

Imagine your town is a toy town on a computer. You pour pretend rain on it. You see where the puddles get deep.
Then the computer gives the town office a list: **clean these drains, keep a pump here, send someone to look there.**

A government office needs more than a clever map. It needs to know **how worried to be, who does each job, whether
it got done, and whom to call.** That is what was added now.

## Built now (branch `feature/control-room`)

| # | What | Like you are 10 | What the government gains |
|---|---|---|---|
| 1 | **Control Room** screen, opens first | One big sign: Routine, Get ready, Deploy teams, Emergency | A decision in seconds, using IMD's rain classes, with the rule shown |
| 2 | **Action list** with a team, a name and To do / In progress / Done | A chore chart for the town | Someone is answerable for every job, and you can see what is left |
| 3 | **Excel download** of the action list | Take the chore chart home | Fits how offices already report |
| 4 | **Officer brief** with file number, officer's name and signature lines | A letter that can be signed | A record on paper for the file |
| 5 | **Draft alert** in CAP format, English and Telugu | A ready-made message that waits for a grown-up to send it | Same message format that India's SACHET alert system is built on |
| 6 | **Possible shelter buildings** and **emergency numbers** | Where to go, whom to phone | Everything needed on one screen |
| 7 | **Light view, bigger text, keyboard use, Telugu** | Easy to read for everyone | First steps toward government accessibility rules |
| 8 | **Random-guess yardstick** in Replay | Did we do better than closing our eyes and pointing? | An honest way to prove any improvement |
| 9 | **Clearer screen** (branch `feature/gov-ui`): three numbered steps, five sections, flat government style | Choose, look, act, like steps 1, 2, 3 in a school book | A new officer can find things without training |

## Still needed, most important first

| Priority | What | What you gain | What it needs |
|---|---|---|---|
| 1 | **Better ground height** (bare-earth data, or measured levels on the reported streets) | The puddles appear in the right streets | 30 m data was tried and was not enough (below) |
| 2 | **Real drain map** from the municipality | Advice about real drains instead of guessed ones | Data from the engineering department |
| 3 | **10 real waterlogging spots** from locals, with ground heights | A fair test of whether the model is right | A walk and a phone |
| 4 | **Rain-gauge data** (IMD or AP planning society) | Replays use the rain that truly fell | A data request |
| 5 | **Shared task list** with logins (commissioner, ward officer, field staff) | Everyone sees the same ticks; today they stay on one device | A server, a database and security work |
| 6 | **Ward-wise view** | Matches how work is assigned | Official ward boundaries |
| 7 | **Send messages** through an official SMS / WhatsApp gateway | Teams get jobs on their phones | Government approval and an account |
| 8 | **Works without internet** | Still usable when the network fails in a storm | A service worker, tested carefully |
| 9 | **Security audit and data-protection review** | Allowed to go live on government systems | An empanelled auditor; DPDP Act 2023 review |
| 10 | **Telugu checked by a Telugu speaker** | No awkward or wrong wording in public | One person, one hour |

## Terrain check

Run on 20 December 2026: 30 m terrain (Copernicus GLO-30) against the current 90 m, with the rain that fell
and 25 % of drains blocked (`data/validation/upgrade_check.json`).

| Day | Rain | Current: hits (zones flagged) | 30 m: hits (zones flagged) |
|---|---|---|---|
| 28 Jun | 7.3 mm | 0 of 3 (1) | 0 of 3 (1) |
| 2 Nov | 20.6 mm | 0 of 4 (4) | 0 of 4 (1) |
| 3 Nov | 54.6 mm | 0 of 4 (5) | 0 of 4 (12) |

**Verdict: not applied.** No day gained a hit. On 3 November the flagged zones came closer to the reported streets
(558-1,409 m became 366-700 m), but more zones were flagged, which by itself brings them closer. GLO-30 also
includes roofs and trees, so this does not clear terrain as a cause. Mapped drains are **not tested**: the map-data
server failed once and then returned no drains.

## The two hackathon days

**Day 1**
1. Merge the branches and run all tests.
2. Go and collect waterlogging spots and ground heights, or ask mentors and locals at the venue.
3. Try hour-by-hour burst rain for the replayed days.
4. Get one person to review the Telugu.

**Day 2**
1. Add the spots to the Replay check and report the result, good or bad.
2. Freeze features at midday. After that only fix bugs.
3. Deploy, open the site early (the free server sleeps), and record a backup video.
4. Practise the demo and the questions in `viva-prep.md`, everyone.

## What we must never claim

* It is **not** an official government service. Do not add government emblems or logos.
* It does **not** issue warnings. Only IMD and the district administration do.
* It is **not** calibrated. Replaying real storms, it has not yet matched a reported street.
* Drain points are **proxies**, and shelter buildings are only **candidates**.
* Ticks and names are saved on **one device only**.
