# 07. Data and security (backend, 21 December 2026)

## Data model (SQLite; `backend/civic/migrations/0001_init.sql`)
```mermaid
erDiagram
  organisations ||--o{ users : has
  users ||--o{ sessions : opens
  reports ||--o{ report_events : "history of"
  users ||--o{ report_events : "acted"
  users ||--o{ reports : "assigned to"
```
`reports` holds the place (latitude, longitude, the 100 m zone), kind, depth class, short text, status and a hashed sender key. `report_events` records every status change with who and when.

## What is protected, and how
| Concern | What the code does | Tested |
|---|---|---|
| Passwords | scrypt with a random salt per user | yes |
| Session tokens | random 256-bit; only a SHA-256 hash is stored; expire after 8 h; logout deletes | yes |
| Guessing passwords | 5 wrong tries lock an email for 15 min; unknown emails behave identically | yes |
| Who may do what | checked on the server for every desk call: officers verify/reject/assign to themselves/progress; only supervisors assign to others, close, reopen | yes |
| Skipping workflow steps | an explicit table of allowed moves; anything else is refused with 409 | yes |
| SQL injection | every query uses bound parameters; reference numbers are pattern-checked first | yes (odd references) |
| Spam | 10 reports per sender per hour; the sender is only a salted hash | yes |
| Repeated/queued submissions | a device-chosen `client_id` makes a retry return the same reference number | yes |
| Privacy | no name, phone, e-mail, IP address or photo is stored; public views hide the reference number and the free text; officer names never reach citizens | yes |
| Secrets | none in the repository; demo password from an environment variable or generated and printed once | yes |

## Known limits (be honest about these)
- **The disk may be temporary.** On the free host the database file is erased when the service restarts. This is a demo store, not a records system.
- The hourly limit uses the `X-Forwarded-For` header when present; a determined sender can forge it. It stops accidents and casual spam, not an attack.
- Sessions are bearer tokens kept by the web app; there is no second factor, no password reset and no audit-log export.
- Free text is stored as text and must be shown as text (the web app does; this is not yet tested end to end).
- No photo upload (would need type/size checks and scanning).
- Not checked by an independent security review.
