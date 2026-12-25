# HOGC Board Games: build spec

Owner: Bryan (product owner) · Delivery lead: Claude · Started 29 Nov 2026 · Mode: Lean (pilot) with a privacy
checklist, because some borrowers may be under 18.

**What:** the Heart of God Church Helpdesk lends board games. Members scan the QR sticker on a box to borrow it,
and scan it again to return it. Telegram reminds them to bring it back by the end of the day. Crew check the
returns that look off.

**Why now and why this way:** HOGC One (the church app) integration depends on IT, who haven't answered. We go live
on our own as a **Telegram Mini App**. Telegram gives identity, messaging and a QR scanner, and data lives in a
Google Sheet the Helpdesk owns. Everything is built so it can later move into HOGC One without reprinting stickers.

Design source of truth: `design/FINAL-DESIGN-SPEC.md`, sections 0a and 0 (other sections are history), plus the
prototypes `private/design/member-prototype.html` and `private/design/crew-prototype.html`. The prototypes embed real
expected weights, so they are **local only** (gitignored `private/`, lead ruling L-01); screenshots of the member
prototype without weights are in `design/shots/member/`. Where the prototypes and this spec differ on behaviour, this
spec wins; on look, the prototypes win.

## 1. Success measures (pilot: 4 Sundays, 10 most-borrowed games)

| # | Measure | Target | Baseline / how measured |
|---|---|---|---|
| M1 | Loans of pilot games recorded in the app | ≥ 90% | Crew tally of boxes out at closing vs open loans in the Sheet |
| M2 | Returns with a scale photo and typed weight | ≥ 95% of app returns | ReturnAttempts tab |
| M3 | Pilot games not back by the next Sunday | ≤ 1 per week | Loans tab (overdue > 7 days); paper sheet history as the baseline |
| M4 | Reminder delivered (bot got no error) | ≥ 90% of loans with write access | Reminders tab |
| M5 | Time from scan to "Borrowed" for a returning member | ≤ 30 s, median | Client timing logged to Health counts (no personal data) |

## 2. People

| Persona | Does | Must NOT be able to |
|---|---|---|
| Member (youth or adult, has Telegram) | Find, borrow, return, return for a friend, watch videos, get reminders | See other members' names (initials only); see expected weights, differences or tolerances; borrow a copy that is out, Inactive or Missing; close a loan without scanning that copy; change anything in the crew view |
| First-timer | Same, after ticking "I agree to the rules" once and typing their CG | Borrow before agreeing |
| Crew (Helpdesk volunteer, listed in the Crew tab) | Everything a member does, plus: check flagged returns, set statuses with a reason, add games and copies, approve videos, print stickers, borrow for a member without Telegram | Delete loan or status history; see member phone numbers (none are stored) |
| IC (Helpdesk in charge; Crew tab role = ic) | Everything crew does, plus: edit the Crew tab, write off Missing games, change settings | — |
| Maintainer (Bryan or a named backup) | Deploys Apps Script and GitHub Pages; holds the bot token in Script Properties | Put the token in the repo, chat, logs or the client |

## 3. MVP stories (Phase 1). Stories marked ⓢ are Should; everything else is Must.

| ID | Story | Key acceptance criteria |
|---|---|---|
| US-ENT-01 | QR entry | Phone camera on `https://<pages>/c/CDN-B` opens Telegram at `t.me/hogc_boardgames_bot?startapp=c_CDN-B` in under 3 s; the code is case-insensitive; an unknown code shows "We don't know this sticker" with a Find a game link |
| US-ENT-02 | In-app scanner | The Scan tab opens Telegram's native scanner (`showScanQrPopup`, 6.4+); it accepts the sticker URL or a bare code; result routing is the same as US-ENT-01 |
| US-BOR-01 | Borrow a free copy | Copy free → quick screen (cover, Available · n of m, shelf, End of day) → Borrow → Borrowed; the server refuses if the copy became out (409 → "Just taken, try another copy") |
| US-BOR-02 | First time | No Members row → welcome (name from Telegram, CG typed once, "I agree to the rules" tick); Borrow is disabled until ticked; consent version + time stored |
| US-BOR-03 | Reminder permission | After the first borrow, if `allows_write_to_pm` is false, ask "Get a reminder when it's due?" via `requestWriteAccess` (6.9+); store the answer |
| US-RET-01 | Return starts with a scan | My games Return and Telegram [Return now] open the scanner with "Scan the sticker on <game>"; arriving by phone camera on my copy goes straight to return |
| US-RET-02 | Return for someone else | Copy out with another member → "Out with J.H." → "Return it for them"; the loan closes with returned_by = me; both get a Telegram message when write access allows |
| US-RET-03 | Scale photo + typed weight | 3 picture steps → photo (shrunk on phone to ≤ 400 KB JPEG) → number pad in grams → Submit; one attempt row per try |
| US-RET-04 | Verdict | Within the copy's tolerance (default ±10 g) → Returned + "Put it back on shelf A2"; off → "Weight looks off · count the pieces · 1 try left"; off twice → "Crew will check" and the loan is flagged; members never see numbers other than the drawn scale and what they typed |
| US-MY-01 | My games | Home lists my open loans with "End of day" and Return + How to play; empty state "Scan a sticker to borrow" |
| US-REM-01 | Reminders | On borrow: "You borrowed X · back by end of day"; 22:00 SGT: "🌙 X is due back tonight [Return now]"; 09:00 next day if still out: "⚠️ X is overdue 🙏"; on return: "Returned ✅" or "Crew is checking"; only when write access is allowed |
| US-FIND-01 | Find a game | Search + six mood tiles across all 68 games; results sorted by loans_rank; badges Available · n of m / Out |
| US-FIND-02 | Where is it | Cabinet drawing with the shelf highlighted, shelf code, n of m available, Scan it to borrow |
| US-VID-01 | Hook and how-to videos | "See it in action" (hook) on quick and spot; "How to play" (how-to) on borrowed and My games; a button shows only when crew have ticked that video "Watched and OK"; opens YouTube via `openLink` |
| US-CRW-01 | Crew mode | Same Mini App; crew (by Telegram id in the Crew tab) get a Crew tab: To check, Copies, Add game |
| US-CRW-02 | Check a flagged return | Photo (served through the API, never a public link), typed vs expected grams, tries, member initials; All good (closes) / Pieces missing (copy → Missing with reason) |
| US-CRW-03 | Statuses | Set Active / Inactive / Missing with a reason; history kept; Inactive hides the copy from members |
| US-CRW-04 | Add a game | One form: name, copies, shelf, weight per copy, players, minutes, mood(s), hook + how-to links; codes auto-generated; prints QR stickers |
| US-CRW-05 ⓢ | Approve videos | Tick "Watched and OK" per video; changing a link clears its tick |
| US-CRW-06 ⓢ | Borrow for a member without Telegram | Crew enters a name + CG; loan marked `by_crew` |
| US-NFR-01 | Saving feedback | 0 s MainButton progress; 3 s "Still saving…"; 15 s "Couldn't confirm — check again" (looks up by request_id, never re-sends blind) |
| US-NFR-02 | Security | Every API call validates initData (HMAC, auth_date ≤ 1 h for writes, ≤ 24 h for reads); crew actions check the Crew tab server-side; bot token only in Script Properties |
| US-NFR-03 | Concurrency | Exactly one of two simultaneous borrows of one copy wins (LockService script lock around every write) |
| US-NFR-04 | Privacy | Stored per member: Telegram id, first name, CG, consent time, write-access answer (no username: PO, 30 Nov). Photos show the scale and box only, kept 30 days, then deleted by a daily job |

## 4. Permissions matrix (every cell is a test)

| Action | Anonymous (no valid initData) | Member | Crew | IC |
|---|---|---|---|---|
| Read games, copies, shelves | ✖ 401 | ✔ | ✔ | ✔ |
| Borrow a free Active copy | ✖ | ✔ | ✔ | ✔ |
| Return own loan / someone else's loan (with scan) | ✖ | ✔ / ✔ | ✔ / ✔ | ✔ / ✔ |
| See other members' names | ✖ | initials only | initials only | initials only |
| See expected weights | ✖ | ✖ | ✔ | ✔ |
| Flags, statuses, add game, approve videos | ✖ | ✖ 403 | ✔ | ✔ |
| Edit the Crew tab, write off | ✖ | ✖ | ✖ 403 | ✔ (in the Sheet) |

## 5. Architecture

```
Phone camera / Telegram ──▶ GitHub Pages: /c/CODE (redirect page) ──▶ t.me/hogc_boardgames_bot?startapp=c_CODE
Telegram (Main Mini App) ──opens──▶ GitHub Pages: the Mini App (Vite + Preact + TypeScript, static)
Mini App ──POST text/plain {action, initData, requestId, payload}──▶ Apps Script web app (doPost)
Apps Script ──▶ Google Sheet (tabs) · Drive folder (photos) · Telegram Bot API (messages)
Apps Script time triggers: 22:00 and 09:00 Asia/Singapore (reminders), 03:00 (photo clean-up)
```

- **Front end:** Vite + Preact + strict TypeScript, built to `dist/` and deployed to GitHub Pages by a GitHub
  Action. The design and CSS port from the prototypes. Telegram script tag first in `<head>`. Hash-free routing
  (state-based screens) so launch params survive. The page refuses to run outside Telegram, except in
  `?mock=1` dev mode on localhost.
- **Back end:** Apps Script (V8). Source in TypeScript under `backend/src`, with the pure domain core shared with
  the front end where useful. esbuild bundles it into `backend/dist/Code.gs`, which is deployed by pasting it or with
  `clasp push` from the maintainer's machine. `doPost` is the only entry point; `doGet` returns a health JSON.
- **Data contract:** tabs found by name and columns by header (never by position); timestamps as ISO text with
  +08:00; free text neutralised (leading `= + - @` → apostrophe). The schema version lives in a Settings cell.
- **Concurrency and idempotency:** `LockService.getScriptLock().tryLock(10000)` around every write, then a fresh
  read, check, write and release. Every write carries a `request_id`; a repeat returns the first result.
- **Photos:** the phone shrinks the photo; it is sent base64 in the POST; Apps Script saves it to a private Drive
  folder (`DRIVE_FOLDER_ID` in Script Properties) and stores the file id. Crew fetch it through the API.
- **QR codes:** the sticker URL is `https://<user>.github.io/hogc-board-games/c/<CODE>`. That never changes, and
  can be swapped to a custom domain or HOGC One later by changing the redirect.
- **Bot:** @hogc_boardgames_bot, with the Main Mini App URL set to the Pages URL. The token lives only in Script
  Properties (`BOT_TOKEN`).

### Hosting and accounts

| Service | Purpose | Owner | Secret? |
|---|---|---|---|
| GitHub repo `hogc-board-games` (public) | Code + Pages hosting | Bryan (move to a church org later) | No secrets in the repo |
| Google account (staging: Bryan's; production: the Helpdesk account) | Sheet, Drive photos, Apps Script | Helpdesk | — |
| Apps Script Script Properties | `BOT_TOKEN`, `DRIVE_FOLDER_ID`, `SHEET_ID` | Maintainer | `BOT_TOKEN` is secret |
| Telegram bot @hogc_boardgames_bot | Identity, Mini App, messages | Bryan → Helpdesk | Token secret |

## 6. Data model (Sheet tabs, header names)

- **Games:** game_id, title, players, minutes, mood, pitch, loans_rank, hook_url, hook_title, hook_ok,
  howto_url, howto_title, howto_ok, box_photo_file_id, active.
- **Copies:** code, game_id, set_letter, shelf, weight_g, tolerance_g, status (Active / Inactive / Missing),
  status_reason, updated_at, location (where the box is kept, free text, e.g. "Helpdesk, Level 2"; added 22 Dec 2026), member_last_g (last weight a member took; never replaces weight_g; added 25 Dec 2026).
- **Members:** tg_id, first_name, username, cg, consent_version, consent_at, write_access (allowed / denied /
  unknown), created_at.
- **Loans:** loan_id, code, tg_id, borrowed_at, due_on, returned_at, returned_by, check_result (ok / crew /
  missing), flagged_at, resolved_by, resolved_at, by_crew, request_id; member_before_g, before_by, member_after_g (weighing before borrowing and after
  returning; added 25 Dec 2026).
- **ReturnAttempts:** attempt_id, loan_id, attempt, typed_g, photo_file_id, verdict, at, request_id.
- **StatusEvents:** at, code, from, to, reason, by.
- **Reminders:** at, loan_id, kind (borrowed / due_tonight / overdue / returned), result.
- **Crew:** tg_id, name, role (crew / ic), active.
- **Settings:** key, value (schema_version, consent_version, tolerance_default_g, reminder hours, pilot_codes).
- **Health:** date, counts only (borrows, returns, flags, errors, median_scan_to_borrow_s).

Seed: 68 games from `data/games.csv` and 110 copies from `private/weights.csv` (the real weigh-in, local only; never
in the repo, lead ruling L-01). `data/weights.sample.csv` has the same games, sets and boxes with fake weights for tests,
CI and anyone without the private file. Shelves are placeholders until the crew record the real ones.

## 7. Out of scope (kept live; move here or out, never both)

Pip, assistant and AI pieces check · Wi-Fi scale (ESP32 kit parked) · several games per checkout · Me page · HOGC One
integration (later; stickers stay valid) · Lost and found module · stock-take screen · payments · real cover images
in the app (crew box photos come in step ⑥; publisher images only as a text link).

## 8. Build order

① **Foundation + walking skeleton:**
- repo scaffold, CI, front-end shell with the Telegram bridge and a mock API, Apps Script backend bundle with
  initData validation and `copy.get`, a seed-Sheet generator, deploy runbook;
- **live:** a test copy opens from a QR via Telegram and shows real Sheet data.

② Borrow (incl. first time, consent, write access, 409 race).
③ Return (scan, photo to Drive, weight, verdict, return for someone, flag).
④ My games + reminders (triggers, Bot API, Reminders tab).
⑤ Find a game, Where is it, videos.
⑥ Crew mode (To check, statuses, add game + stickers, approve videos, borrow for a member without Telegram, box
photos).
⑦ Hardening: saving states, offline and slow network, photo clean-up job, Health counts, privacy notice, sticker
printing sheet, maintainer runbook.

Each step ends demoable and with tests; tag `step-N-complete`.

## 9. Test plan

- **Unit tests (Vitest):** domain rules (borrowable, verdict with tolerance, due/overdue in SGT, codes,
  neutraliser, idempotency), initData validation (valid, tampered, expired, missing), permissions matrix.
- **Backend contract tests:** the bundled Code.gs runs in Node with a fake SpreadsheetApp, LockService,
  DriveApp, UrlFetchApp and PropertiesService, so the real handler code is exercised (borrow race, return flows,
  crew 403).
- **Front end:** component tests + Playwright on phone profiles against the mock API, with the Telegram WebApp
  object stubbed (themes, safe areas, MainButton, BackButton, scanner).
- **Real devices (the user):** iPhone + Android in Telegram at the end of each step from ② on; Telegram Desktop for
  crew mode.

## 10. Cadence

The lead verifies each step (re-runs tests, looks at screenshots) before tagging. The user sees a demo at the end
of each step. Never unattended: anything touching the live Sheet, the bot token or deletion.
