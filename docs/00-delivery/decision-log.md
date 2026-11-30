# Decision log (product owner decisions only)

| ID | Date | Question | Decision | Default? | Affects |
|---|---|---|---|---|---|
| PO-01 | 26 Nov 2026 | Final design | Shop base + Play personality + Arcade map, from the team vote; ≤ 12 words a screen | No | All screens |
| PO-02 | 27 Nov 2026 | Show weights to members? | Never. Members see only the drawn scale and what they type; crew see numbers | No | Return, crew |
| PO-03 | 27 Nov 2026 | Mascot / AI | No Pip, no AI agent linked | No | Scope |
| PO-04 | 27 Nov 2026 | How returns are checked | Photo of a normal kitchen scale + typed weight; Wi-Fi scale parked | No | Return |
| PO-05 | 27 Nov 2026 | Reminder channel | Telegram only | No | Reminders |
| PO-06 | 27 Nov 2026 | Added back | Find a game, videos, in-app scanner; every return starts with a scan; return for someone else | No | Scope |
| PO-07 | 27 Nov 2026 | Loan length | Back by end of day; Telegram reminder at 22:00; nudge next morning | No | Due, reminders |
| PO-08 | 29 Nov 2026 | Videos | Two per game: a hook before borrowing, a simple how-to after; members see a video only after crew approve it | No | Videos |
| PO-09 | 29 Nov 2026 | Pictures | Crew photograph their own boxes; no publisher art in the app | No (lead recommendation, user asked for real pictures) | Covers |
| PO-09b | 1 Dec 2026 | Pictures | Show publisher covers by URL (cover_url), lazy; crew box photo first; generated cover as fallback; CSP img-src https:. Images are never downloaded or committed | Yes (PO) | Covers |
| PO-10 | 29 Nov 2026 | Go live without IT | Telegram Mini App; GitHub Pages + Google Apps Script + Google Sheet; $0 | No | Architecture |
| PO-11 | 29 Nov 2026 | Bot | @hogc_boardgames_bot, created by the user; token never shared | No | Bot |
| PO-12 | 29 Nov 2026 | Repo | New repo `hogc-board-games` | No | Repo |
| PO-13 | 29 Nov 2026 | Build before the Helpdesk Google account | Yes: staging on the user's own Google account, move to the Helpdesk account before the pilot | No | Accounts |

## Parked (shown in the app until resolved)

| ID | Item | Shown as |
|---|---|---|
| PK-01 | Privacy notice approval by the Helpdesk IC | "Privacy notice: not yet approved" line on the welcome screen in staging |
| PK-02 | Real shelf codes | Shelves seeded as placeholders; the crew view flags "shelf not set" |
