# Build progress: HOGC Board Games · Current step: ④ messages + ⑤ videos (built, deployed to staging; PO runs authorize, then phone test) · Last good state: tag `step-2-complete`, 30 Nov 2026

## Done (verified)
- [x] 30 Nov, step ① live on staging: public repo bryantatai/hogc-board-games, CI and Pages green; Sheet "HOGC Board
  Games (staging)" on the PO's personal account, from a seed with real weights; bound Apps Script deployed by clasp
  (one deployment; `npm run deploy:backend` redeploys the same /exec URL); `BOT_TOKEN` set by the PO; BotFather Main
  Mini App set; phone test passed (CDN-B, cdn-b, ZZZ-9, home). Tagged `step-1-complete`.
- [x] Phase 0: SPEC.md, decision log, CLAUDE.md, design references, seed data copied (29 Nov 2026)
- [x] Step ① scaffold: one package (`web/`, `backend/`, `shared/`, `scripts/`), strict TypeScript (three configs: browser,
  Apps Script without DOM, Node), ESLint, Vitest, Playwright (:5174, Chromium 390×844), Vite (base `/hogc-board-games/`),
  Preact. Exact pins resolved with `npm install --before=2026-11-15`; lockfile committed.
  Proof: `npm run typecheck`, `npm run lint` clean.
- [x] Step ① CI + Pages workflows (`.github/workflows/ci.yml`, `pages.yml`; actions pinned to commit SHAs). Proof: YAML
  parses; same commands pass locally. Not yet run on GitHub (no remote).
- [x] Step ① initData validation (`shared/initdata.ts`). Proof: `shared/initdata.test.ts` (valid, tampered, wrong bot,
  missing hash, expired for reads/writes, future date, spaces + "+" + unicode in both encodings, signed bytes, 2^53+1 id).
- [x] Step ① Apps Script bundle (`backend/dist/Code.gs`, doGet/doPost, `session`, `copy.get`). Proof:
  `backend/test/contract.test.ts` runs the BUILT file in a Node vm with fake Apps Script services: health check,
  session (new member, member, crew, IC, SHEET_ID blank vs set), copy.get (free, out with someone → initials only,
  out with me, unknown, Inactive hidden from members, bad payload), unauthorized (tampered, missing, expired, wrong
  bot), not-JSON, no BOT_TOKEN, missing column, columns found by header in a shuffled tab, and no weight/tolerance
  key in any member-facing response. `backend/test/sheet.test.ts`: script lock (10 s, busy, always released),
  appendRows (by header, formula guard, "@" text format, numbers, booleans).
- [x] Step ① seed Sheet (`npm run seed` → `backend/dist/seed.xlsx`): 10 tabs with SPEC §6 headers, 68 games, 110
  copies, Settings rows, empty Crew, text-formatted columns (300 rows). Proof: `scripts/seed.test.ts`,
  `shared/catalogue.test.ts` (counts, unique codes, CDN-B = Codenames set B, code snapshot).
- [x] Lead ruling L-01 (real weights never in the repo or its history): real files moved to gitignored `private/`
  (`weights.csv`, `design/` prototypes); `data/weights.sample.csv` with fake weights; seed / mock read the private file
  when present, tests / Playwright / CI always use the sample; `design/shots/member/` (25 weight-free shots); local
  history rewritten. Proof: `git log --all -- <the four paths>` prints nothing; `scripts/seed.test.ts` (sample forced
  in tests; sample boxes = private boxes when the private file exists).
- [x] Step ① Mini App: Telegram bridge with version gates and a dev mock, API client with typed results and 3 s / 15 s
  states, dev mock API, screens (copy, unknown sticker, outside Telegram, loading skeleton, plus home with scanner and
  problem screens), sticker redirects (`404.html` + 110 generated `c/<CODE>/index.html`), production CSP.
  Proof: `web/src/tg.test.ts`, `web/src/api.test.ts`, `web/src/web.test.ts`, `scripts/sticker-pages.test.ts`,
  Playwright `web/e2e/step1.spec.ts` (10 tests), `scripts/check-dist.ts` on every web build, screenshots in
  `docs/04-technical/screens-step1/`.
- [x] Step ① docs: `docs/04-technical/architecture.md`, `docs/07-release/deploy-runbook.md`.

Totals at this state: see the latest check run in the step ① report (Vitest and Playwright counts).

## In progress
- Multi-borrow + return day (1 Dec, PO): a bag (＋ Add another game → scanner; up to Settings max_games_per_borrow, default 3) borrowed in one `loan.borrowMany` call (one lock; per-game request ids; taken games reported, the rest go through). Return day: Tonight / Tomorrow / Pick a day up to Settings max_loan_days (default 7); stored in due_on, so reminders and overdue follow it; bot message says the day. History (2,168 loans) shows 16% were 2+ games.
- Featured daily mix (1 Dec, PO): 5 cards a day, same for everyone that day: crew pick (or a top-5 borrow), hidden gem (lower half by rank), new arrival (copies added in the app in the last 30 days), quick one (≤15 min), then other moods; free copies first; only games with a hook. Auto-advances every 5 s with dots, pauses 8 s after a touch, still under reduced motion. How to play now also shows on the game and sticker pages (PO), still only after crew tick it.
- Polish (1 Dec): Add a game in the app (`crew.addGame`: game id from the title, copies -A…, QR stickers drawn in the app with qrcode, now a runtime dependency loaded only by crew); crew box photos (`crew.boxPhoto`, saved in the photo folder). Covers: 6 wrong/broken links removed (Secret Hitler, Uno, Uno No Mercy, Uno Party, Apples to Apples, Decrypto) → generated cover until crew take a box photo; Uno Flip → Wikipedia box cover. BoardGameGeek refuses automated requests (API needs an account).
- Bug sweep + Sheet tidy (1 Dec): 12 confirmed bugs fixed from two independent reviews (server: hand-typed keys not updated, network error re-sends, Drive files outside the photo folder served, cache race, crew removal delay; app: lend/moment retry duplicates, dark badge contrast, role lost on boot failure, typed text lost on error, Moment copy length, camera focus/Escape). appendRows writes only app columns after the last app row. tidySheet (auto once per TIDY_VERSION via sendQueued; or run in the editor): Guide tab, header notes + warning-only protection, drop-downs/tick boxes, hidden technical columns, helper columns (game, borrower, CG), row highlights, data clean-up.
- Find redesign (1 Dec, PO: "like HEYTEA"): Featured carousel (Settings `featured` = crew picks, e.g. `CDN, TTB`; else the most borrowed with a hook), the catalogue pitch as each game's hook line, quick-pick rows (Under 15 minutes, Big groups 6+), moods, all games.
- Moments (1 Dec, PO idea): photo + caption from a game a member has out (or returned in the last 2 days), consent tick, crew approve before it shows (PO chose this: photos may show youths); approved ones on the game page with initials only; hidden ones' photos deleted at 03:00; 5 a day per person. New Moments tab is created automatically on first use.
- Step ⑦ hardening (1 Dec): `dailyHousekeeping` 03:00 deletes return photos older than 30 days (kept while a crew check needs them; ReturnAttempts.photo_file_id → deleted) and writes the Health row for yesterday; `sendQueued` installs any missing trigger itself (no extra authorize). Offline banner. Rules sheet: photos deleted after 30 days. docs/07-release/maintainer-runbook.md. Where is it hides the tab bar (PO: two scan buttons).
- Step ⑥ crew mode (30 Nov, built and tested: 266 unit/contract, 43 Playwright): dashboard Games tab → tap a game → per copy: shelf code (`crew.shelf`) and status Active / Inactive / Missing with a reason (`crew.status`, StatusEvents; refused while the copy is out); Found it; video ticks; crew checks with photos. Lend to someone without Telegram (`crew.borrowFor`: Members row with a made-up id x-…, loan by_crew, never messaged). Sticker sheet: `npm run stickers` → docs/stickers/stickers.pdf (110 stickers, A4). Not built: Add game in the app (add rows in the Sheet, then `npm run stickers`), box photos.
- Steps ④ + ⑤ (30 Nov, built and tested: 261 unit/contract, 40 Playwright). Needs the PO to run `authorize` once more (new permissions: send to Telegram, time triggers); it installs the jobs.
  - Outbox: borrow / return / crew decisions queue a Reminders row (`queued`); `sendQueued` (every minute) sends via the Bot API and records `sent HH:MMZ` / `skipped: …` / `error: …`. Only members with write_access = allowed get messages.
  - `remindDueTonight` (22:00 SGT) and `remindOverdue` (09:00 SGT, one nudge per loan) queue and send, with a ↩️ Return now button (t.me startapp link to the copy).
  - Videos: hook ("See it in action") on the copy and Where-is-it screens; how-to ("How to play") on Have fun and My games. Only after crew tick "Watched and OK" in the dashboard Games tab (`crew.video`), and only real YouTube links.
  - Gaps: `crew.restore` (Found it: Missing → Active, StatusEvents); the Crew-only screen shows the person's Telegram ID.
- Step ③ return: built and tested (226 unit/contract, 21 Playwright on Edge), backend deployed to staging. Needs the
  PO to run `authorize` once in the Apps Script editor (new Drive permission for photos), then a phone test; then tag
  `step-3-complete`.
  - `loan.return` (write, lock, request-id idempotent): base64 JPEG ≤ ~600 KB + typed grams (1–20000). Photo → private
    Drive folder (created on first use, id saved as `DRIVE_FOLDER_ID`). One ReturnAttempts row per try. Within
    tolerance (copy `tolerance_g` → Settings `tolerance_default_g` → 10 g) → loan closed `ok`; first miss → `retry`
    (loan stays open); second miss or no expected weight → loan closed with `check_result = crew` + `flagged_at`.
  - A copy whose last loan is `crew` and not resolved shows "Crew is checking" and can't be borrowed (409).
  - Scanning my own out copy opens Return; someone else's shows "Return it for them".
  - Screens: 3 picture steps, camera (`<input capture>`, shrunk on the phone to ≤ 400 KB, EXIF dropped), "Can you read
    it?" + Retake, number pad, Thanks + shelf, Weight looks off, Crew will check. Screenshots in
    `docs/04-technical/screens-step3/`.

## Done (step ②)
- [x] 30 Nov, step ② borrow live on staging and verified on the PO's phone; tagged `step-2-complete`. Members row:
  tg_id, first name, CG, consent, write_access (no username). Back on every screen leads home (PO request).

## Decisions made without the user
| Date | Decision | Reasoning | Revisit? |
|---|---|---|---|
| 29 Nov | Preact + Vite + TS for the Mini App | Small bundle for Telegram's webview, React-like for future maintainers | No |
| 29 Nov | Apps Script backend written in TS and bundled | Unit-testable domain, one pasteable Code.gs | No |
| 29 Nov | Crew mode inside the same Mini App (role from the Crew tab) | One app to maintain, Telegram identity for crew too; the Sheet stays the bulk-edit tool | Ask user (G0 Q1) |
| 29 Nov | Public repo | Free GitHub Pages needs a public repo; nothing secret in it | If the user has GitHub Pro |
| 29 Nov | `game_id` = 3-character prefix from the title (rule in `shared/codes.ts`, e.g. Codenames → CDN); copy code = `game_id-set_letter` | Short, readable, unique, stable; the October BG-nnn-L logic doesn't fit the CDN-B format | Before stickers are printed |
| 29 Nov | Boxes with no set letter ("-", 40 boxes) get the first free letter (usually A); a repeated label gets the next free letter | Every box needs a unique code; the sticker itself names the box | Ask user (Q1, Q2) |
| 29 Nov | `copy.get` also returns `players`, `minutes`, `mood` | The prototype's quick screen shows fact tiles; all three are public game facts | No |
| 29 Nov | Opening the app with no sticker shows a small home ("Scan a sticker to borrow" + Telegram's scanner) | Otherwise the Main Mini App would open on a blank page | No |
| 29 Nov | Telegram mock and mock API are dev-only (`npm run dev`, `?mock=1`, localhost) and stripped from production | Keeps sample data and weights out of the published site; `scripts/check-dist.ts` fails the build otherwise | No |
| 29 Nov | Production `index.html` carries a Content-Security-Policy (self, telegram.org, script.google.com, script.googleusercontent.com) | Enforces "no outside requests" in the browser | No |
| 29 Nov | Telegram header colour = brand ink #111111 (6.9+; `bg_color` before), background and bottom bar = `secondary_bg_color` | Matches the black brand band and the page | No |
| 29 Nov | Crew tab: blank `active` counts as active; a role other than `crew` / `ic` counts as member | Forgiving for hand edits, least privilege for typos | No |
| 29 Nov | Copies `status` blank or unrecognised counts as Active; Missing shows to members as "Missing"; Inactive is "not found" for members | SPEC: Inactive hides the copy | No |
| 29 Nov | `tolerance_g` left blank in the seed (= Settings `tolerance_default_g` 10); Settings keys `reminder_due_hour` 22, `reminder_overdue_hour` 9, `pilot_codes` blank | Spec defaults; one place to change | No |
| 29 Nov | `doGet` reads `schema_version` from Settings and adds `bot_token: set/missing` (never the token) | Lets the maintainer check setup from a browser | No |
| 29 Nov | Built files (`backend/dist/`, `web/dist/`) stay out of git; CI uploads `Code.gs` + `seed.xlsx` as the "deploy-files" artifact | One source of truth; the maintainer downloads from Actions or gets them from Claude | No |
| 29 Nov | Scripts are `.ts` run by Node's built-in type stripping (Node ≥ 22.18), no `tsx` | One less dependency | No |
| 29 Nov | L-01 follow-through: also removed from history two real weights in the notes of `docs/reference/oct-pilot/game-content.csv` and left out `weight.png` (its scale thumbnail shows a real weight); CI uploads only `Code.gs` (its seed has fake weights); sticker pages are built from the sample's boxes | Same rule as L-01: no real weight anywhere public | No |
| 29 Nov | Dependencies (all exact pins, ≥ 2 weeks old): preact (UI), @fontsource/anton + plus-jakarta-sans (self-hosted fonts), vite (build), typescript, eslint + @eslint/js + typescript-eslint (lint), vitest (tests), @playwright/test 1.63.0 (matches the pre-installed Chromium), esbuild (Code.gs bundle), write-excel-file (seed.xlsx, small, writes "@" text format), @types/node | Each is used by a step ① deliverable; no React, no component-test library (Playwright covers screens) | No |

| 30 Nov | No username stored; Members.username is left blank | PO: "we just need their tele id, name and CG" | No |
| 30 Nov | First-time join and the first borrow are one call (`loan.borrow` with `join`) | One lock, one round trip; nothing is written if the copy was just taken | No |
| 30 Nov | loan_id = "L-" + the request id's 20 characters | A repeat of the same request finds the same loan | No |
| 30 Nov | CG: letters, digits, spaces and - / &, 1–20 characters, upper-cased | Short, readable, nothing formula-like | If CGs have other shapes |
| 30 Nov | The reminder permission is asked once, right after a borrow, only if Telegram says the bot can't message yet | SPEC US-BOR-03; no nagging | No |
| 30 Nov | A copy already out with the borrower answers as a success with that loan | A second phone or a double tap shouldn't look like an error | No |
| 30 Nov | Unconfirmed saves (network error or 15 s) show "Couldn't confirm" + Check again, which re-sends the same request id | Never re-sends blind (US-NFR-01) | No |
| 30 Nov | `PW_CHANNEL=msedge` in playwright.config.ts | This PC has Edge but not Playwright's Chromium | No |

| 30 Nov | Camera = `<input type=file capture=environment>` started from an on-page button, not the MainButton | A label tap is a real user gesture on every Telegram client; MainButton clicks are not, so file pickers can be blocked | No |
| 30 Nov | "Off twice" closes the loan (box is at the Helpdesk) but flags it; the copy is not borrowable until crew resolve it (step ⑥) | The member can leave; nobody borrows a box with missing pieces | No |
| 30 Nov | A copy with no expected weight goes straight to "Crew will check" | Nothing to compare against | When crew weigh it |
| 30 Nov | Return photos: one private Drive folder, created by the script on first use | No manual setup; nothing shared | No |
| 30 Nov | Telegram messages on return (incl. "returned for you") wait for step ④ with the Bot API work | One place for all bot messages | No |

| 30 Nov | Crew dashboard (PO asked for an HTML dashboard; chose "Crew tab in the app"): `crew.dashboard`, crew/IC only, from the home screen | Live, behind Telegram sign-in, no extra login; first piece of step ⑥ | No |
| 30 Nov | Crew see a borrower's first name + CG on the dashboard (SPEC §4 said initials only) | Crew must follow up overdue loans; they see the same in the Sheet | No: PO confirmed 30 Nov |
| 30 Nov | Writes use one format call per block (was one per column); photos shrink to 250 KB | PO saw ~5 s to "Thanks!" | No |

| 30 Nov | Dev dependency qrcode 1.5.4 (+ @types/qrcode 1.5.5), exact pins | QR test kit now (`npm run test-kit` → docs/test-kit/: PNG per copy + A4 PDF); sticker printing sheet in step ⑦ | No |
| 30 Nov | My games / Find / Where is it brought forward from steps ④–⑤ (PO: "no browse"), one `browse` call | PO asked; matches the mockups | No |
| 30 Nov | Take photo = in-app camera (getUserMedia), gallery as fallback | Telegram Android sends <input capture> to the photo picker (PO's Samsung) | No |

| 30 Nov | Messages are queued in Reminders and sent by a one-minute trigger | Borrow/return never wait on Telegram; up to ~1 min delay is fine | No |
| 30 Nov | One overdue nudge per loan (not daily) | Spec: "a nudge the next morning"; no nagging | Ask IC |
| 30 Nov | Not done from ⑤: the cabinet drawing on Where is it | Shelves are still "?"; the big shelf code is enough until crew record shelves | When shelves are set |

| 1 Dec | Speed: one `boot` call at start (session + browse + the sticker copy) instead of three; Games/Copies/Crew/Settings in the Apps Script cache for 60 s (writes through the app drop it; writes always read the Sheet); My games / Find from the last visit (localStorage, per user) then refreshed; API URL built into index.html (<meta name=hogc-api>); preconnect to Google | Measured ~2 s per Apps Script call; that was paid 3× at start plus a config.json round trip | No |
| 10 Dec | Speed, round 2. Server: start-up reads (boot, browse, copy.get, session) also take Members, Crew and the live loans from the script cache, read in two cache calls; cache time 60 s → 2 min; a write through the app, a hand edit of a cell (new `onEdit` trigger) or a row added/deleted by hand (new `onSheetChange` trigger, installed by the every-minute job) drops the cached copy at once; the every-minute job keeps the cache filled. Crew actions and all writes still read the Sheet. App: index.html sends the boot call itself before the app code loads, shows the brand band and calls `ready()` early; a scanned game's cover, name and facts show at once (last visit, else the catalogue built into the app) while the shelf status loads; the crew chip is remembered; My games updates the moment a borrow or return succeeds; fonts preload | Measured 10 Dec: an Apps Script call costs ~1.1 s before it does anything, and opening the Sheet + one tab adds 1–2 s | Only changes no person typed (another script, an import) can take up to 2 min to show (`CACHE_SECONDS` in backend/src/db.ts) |
| 10 Dec | Return photos come from the in-app camera only: no "Choose from gallery" and no file-picker fallback; if the camera is refused the screen says to allow it or ask the crew. Moments and crew box photos keep the gallery. The three return steps are a plain list (no cards) reading "Weigh the box at the returns counter", "Take a photo of the weight", "Type the weight in grams" | PO: a gallery photo lets people reuse an old picture; the step cards looked tappable | Replaces the 30 Nov "gallery as fallback" row. A phone whose camera won't start in Telegram can't return by itself |
| 10 Dec | Speed, round 3 (borrow and return). A member's write takes Games, Settings, Crew and Members from the script cache inside the lock; Loans, Copies and ReturnAttempts are still read from the Sheet. New rows are collected during the write and added once per tab just before the lock is released, reusing the read already made. Sheet reads per request: borrow 10 → 3, three games 20 → 3, return 7 → 3 (5 when it closes the loan). A write that fails half-way now adds nothing | PO: borrow and return felt slow; each Sheet read costs about half a second | Crew actions still read everything from the Sheet |
| 10 Dec | Return opens on step 1 only: the button is "I've weighed the game"; Take photo appears after that. Steps now say "returns shelf" and "game" | A tester thought the first step was the photo | No |
| 10 Dec | Return order swapped: weigh → type the weight → take the photo; "Use photo" sends it. Heading "Type the weight" | PO: typing first, the photo then proves the number | No |
| 10 Dec | CG suggestions are our own buttons under the box, not the browser's datalist | On Android Telegram the datalist pop-up drew as a see-through sheet over the Lend screen | No |
| 10 Dec | Crew check: a line says to count the pieces; buttons are "All pieces here" / "Pieces missing". Pieces missing now sets the copy to not in use (Inactive), not Missing | PO: Missing means the whole game can't be found; the buttons were not clear | No |
| 10 Dec | A game's page has a big Borrow button under the title, as well as Telegram's bottom button | A tester could not find Borrow: the bottom button's text is small and can't be made bigger | No |
| 10 Dec | After the first borrow, one line on Have fun! says Telegram will ask to message you and why; Telegram's "Allow messaging" pop-up opens 2.5 s later (PO chose this over button-only) | A tester did not know why the pop-up appeared (its text is Telegram's and can't be changed) | No |

| 11 Dec | Connected scale (PO, 11 Dec): returns weigh on an ESP32 + HX711 scale at the Helpdesk. The scale tells the backend when a box goes on or comes off (+ a heartbeat a minute); "Weigh now" in the app takes the steady weight at that moment for that return. Members never see a number; the photo stays (box on the scale). Typed returns still work | Ties each reading to one return without the scale polling all day; the stable app keeps working | No |
| 11 Dec | Scale returns judged at 3 g (Settings `tolerance_scale_g`), typed returns stay at 10 g (`tolerance_default_g`) | PO asked for 3 g; the scale reads to ~0.1 g and re-zeroes itself when the plate is empty. Expected weights came from other scales, so crew re-weigh boxes on this scale ("Read the scale" on a box) | After a week of scale returns |
| 11 Dec | Settings `scale_returns`: off (default) / crew / on | Switch it on for crew first, then everyone, without a release | No |
| 11 Dec | Scale off or not reporting → Weigh now goes on and the return goes to a crew check with the photo | Members are never stuck, and never type a weight | No |
| 11 Dec | Scale readings live in the script cache, not the Sheet; the scale signs its reports with `SCALE_KEY` (Script Properties) | They change every time a box moves and matter for minutes | No |
| 22 Dec | Each box gets a location (PO): Copies `location`, free text ≤ 40 characters, set per box on the crew game page (`crew.location`, blank clears it) and once for all boxes in Add a game. Members see it above the shelf code (Where it is, the copy screen, "put it back", the returned message). The migration `location-2026-12-22` adds the column; until then the app reads it blank | Boxes are not all in one place; the shelf code alone doesn't say which room or cabinet | No |
| 22 Dec | A box's location takes the word "Shelf"'s place for members ("📍 Games Cart", plus the shelf code only if one is set; the message says "(Games Cart · B3)"). Crew tap a place from Settings `locations` (default "Helpdesk Cupboard, Games Cart", added by the migration `places-2026-12-22`), plus any place already typed on a box; typing another still works. "No place" (was "No shelf") = neither a location nor a shelf code | PO: a cart or cupboard isn't a shelf; places will grow without a release | No |

## Blocked
- Nothing.

## Open questions for the user (defaults in brackets)
1. Crew view inside the Telegram app? [yes, plus the Sheet for bulk edits]
2. ~~Are some borrowers under 18?~~ PO, 30 Nov: keep only Telegram id, name and CG.
3. ~~Members without Telegram?~~ PO, 30 Nov: crew borrow for them (step ⑥).
4. Staging on your own Google account first? [yes]
5. Success measures M1–M5 in SPEC.md OK? [yes]
6. ~~40 boxes with no set letter~~ PO, 30 Nov: yes, the sticker is the only label.
7. Two boxes each of Ramen Fury and Throw Throw Burrito are labelled "A"; the second in the weigh-in list became B
   (RMF-B, TTB-B; the crew can tell them apart by weight with the private file). Crew relabel those boxes "B" when
   stickering? PO, 30 Nov: yes.
8. ~~Weights in the public repo?~~ Answered by lead ruling L-01: real weights only in gitignored `private/`.

## Next action
- PO: Apps Script editor → choose `authorize` → Run → allow Drive; then the step ③ phone test (see the chat).
- Then step ④: My games + reminders (Telegram messages on borrow, 10 pm, overdue, returned).

## 1 Dec 2026: loan history applied (backend @20)
- loans_rank set from 2,168 real loans; 11 often-borrowed games added (AZL ASP CHS CHC MCE LSL MNI RFI CTN MNC CCL,
  15 copies, shelf "?", unweighed). game_id pinned in data/games.csv; all 110 earlier sticker codes unchanged.
- Crew weigh new boxes in Crew dashboard → Games → copy → Weight. Until then a return of that copy goes to a crew check.
- Settings tab now shows max_loan_days (7), max_games_per_borrow (3), featured.
- CG box suggests CG codes from the history; Back keeps the list, search and scroll position.

## 10 Dec 2026: crew dashboard Games tab redesigned (web only, not deployed)
Why: PO found the Games list and per-copy settings clunky. A PM review and a UX walk-through (as crew, one-handed at the
counter) agreed: video ticks filled the list rows, each copy had three Saves, a status change did not save until a second
Save, and saving one field wiped the others.
- Games list: cards instead of a table. Cover, title, shelf, "2 of 3 free" / "All out", and a chip only when something
  needs crew (missing, to check, not weighed). Search also matches sticker codes (SPL-B) and a shelf. Filter chips with
  counts: Out, Missing, Not weighed, No shelf, Videos to check. "Add" sits beside search.
- A game opens as its own page (`web/src/screens/DashGame.tsx`); Telegram's Back returns to the list or to Today with
  search, filter and scroll kept. Per copy: state chip (On shelf / Out · who / Being checked / Missing / Not in use),
  shelf + weight with one Save, then Mark missing / Take out of use (reason required, quick picks) or Found it / Back in
  use. Videos and box photo sit below the copies.
- Add a game is its own page, says what is still needed, and offers Add another.
- Today: tiles three across so crew checks start on the first screen. Members: "1 out" chip; each tab keeps its search.
- No API or Sheet change. Not done (needs backend): which games still lack a box photo, one call to set a shelf for all
  copies, editing a game's details after adding it.
- Tests: crew e2e rewritten for the new screens (+3 new); the two crew-dashboard look baselines regenerated; axe clean on
  the list, game page and add form, light and dark.

## 19 Dec 2026: crew can return a game for a member from the dashboard (web only)
- A copy that is out now shows "Return for <name>" on its card in the game's page (`DashGame.tsx`). It opens the same
  weigh-and-photo return as scanning the sticker (`loan.return`, returned_by = the crew member), so no sticker scan is
  needed. Back goes to the game's page; Done after "Thanks!" does too; a flagged return goes back to Today.
- No API, backend or Sheet change. Test: one new crew e2e in `web/e2e/browse.spec.ts`.
- Seen while testing: "Back from a game returns to the same place in the list" (browse.spec.ts) fails about half the
  time on this laptop, with and without this change. Not fixed here.

## 24 Dec 2026: crew can download QR stickers from the app (web only)
- "Download QR stickers" on every game's dashboard page and after adding a game. It opens `stickers.html` in the normal
  browser (Telegram's window often blocks downloads), which makes an A4 PDF: 8 stickers a page, 89 x 58 mm, QR 48 mm,
  the same size as the December test sheet.
- No API, backend or Sheet change. Tests: `sticker-pdf.test.ts` and additions in `web/e2e/browse.spec.ts`.
- Not tried yet: a real phone, Telegram's own window, a printed page.

## 24 Dec 2026: borrowing history and crew help on the dashboard (web + backend)
- Recent → **See all**: every loan, newest first, 20 a page, filtered by day borrowed, name or CG, and game. New crew-only
  read `crew.history` (`shared/history.ts`); no Sheet change. Deploy the backend before the web app, or See all errors.
  It replaces "Show earlier days".
- **Help** beside Refresh: 11 picture guides (one line and one picture a step, "More" for detail) and common questions,
  with one search over both. Words: `web/src/help.ts`. Pictures: `web/public/guide/`, made by
  `docs/how-to-videos/guide-pics.cjs` in the planning repo from the demo app (sample weights, no publisher covers).
- The published files are public: Help never says how close a weight must be, and links no Sheet.
- Later the same day: `hotspot` and `fix` guides and `scale-page` corrected to the 22 Dec scale firmware (username Wi-Fi,
  tries again by itself, red line with the reason, remembers one Wi-Fi).
- Crew override (PO, 24 Dec): on "Return for them" crew may weigh as usual or tap **Crew: skip weighing** → "All here, return it".
  New write `crew.return` (`returnUnweighed`): crew only, not their own loan, no photo; kept in ReturnAttempts as
  `weighed_by` = crew. Deploy the backend before the web app.
- Weighing before borrowing (PO, 25 Dec): built, tested and put live. Each game is weighed as it is scanned (no photo); the
  return is compared with the crew weight, then with the weight before borrowing. Member weights sit in their own blue columns;
  the crew weight changes only when crew tick it in a return check (StatusEvents keeps old, new and who). Settings:
  `borrow_weigh` (on / crew / off), `tolerance_sheet_g`.
- No borrowing limits (PO, 25 Dec): `max_games_per_borrow` and `max_open_loans` = none; a number brings a limit back. One tap
  takes at most 30 games.
- Fixed: a second game's page could open partway down (it reused the last game page's scroll position).
- iPhone test profiles: 18 tests stop at the camera step or the Back-scroll check (no pretend camera in WebKit on this PC; the
  same 13 failed before this work). Try a return on a real iPhone.
- When the scale gets the several-networks firmware (planning repo, branch `scale-several-networks`): update the `hotspot` and `fix` guides and the `scale-page` picture.

## 27 Dec 2026: crew message a borrower (web + backend)
- Dashboard, each game that is out: **Message (name)** opens their Telegram chat with "Have you returned …?" as a draft; crew
  tap Send from their own account. New read `crew.contact` (crew only, only for a game still out).
- Usernames are still not stored (PO, 30 Nov): the server asks Telegram (`getChat`) when crew tap, and keeps nothing.
- No username, or a person who never opened the bot: the card says so. People crew typed in by name have no button.
- Found the same day: no bot message had ever been delivered (every Reminders row "error: network" since 1 Dec), and Message
  got no answer either. Likely Google's "connect to an external service" permission was left out. `authorize` now asks for every
  missing permission and says if Telegram answers; `/exec?telegram=1` tells the same in one word.
- A message still queued after 15 minutes is marked `skipped: too old` and never sent, so a backlog can't go out in a burst (PO).

## 27 Dec 2026: crew Settings and invite links (web + backend)
- Dashboard → **⚙️** (ICs only, checked by the server): add someone who already uses the app, or make an invite link for
  someone who doesn't; take a link back; remove crew. ICs are changed only in the Sheet, so nobody can lock everyone out.
- A link works once, for 7 days. It is a Crew row with `tg_id` = `invite-<expiry>-<secret>`; **Join** swaps in the person's own
  Telegram id from Telegram's signature. If their Telegram name differs from the name typed, both are kept in `name`.
- New actions: `crew.team`, `crew.invite`, `crew.add`, `crew.remove`, `crew.join`. No new tab or column. Backend first.
