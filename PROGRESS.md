# Build progress: HOGC Board Games · Current step: ① foundation + walking skeleton (built and tested locally; live deploy waiting on the user) · Last good state: step ① local commits on `main`, 29 Nov 2026

## Done (verified)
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
- Step ① live check: the user follows `docs/07-release/deploy-runbook.md` (Sheet, Apps Script, token, Pages, BotFather),
  then opens `…/c/CDN-B` on a phone. Tag `step-1-complete` after that.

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

## Blocked
- Repo `bryantatai/hogc-board-games` not created yet (user is creating it). Work happens locally until then; CI and
  Pages have not run on GitHub.
- Live check of step ① needs the user's deploy (runbook steps 1–8).

## Open questions for the user (defaults in brackets)
1. Crew view inside the Telegram app? [yes, plus the Sheet for bulk edits]
2. Are some borrowers under 18? [assume yes: least data, privacy note approved by the IC before the pilot]
3. Members without Telegram? [crew borrow for them]
4. Staging on your own Google account first? [yes]
5. Success measures M1–M5 in SPEC.md OK? [yes]
6. 40 boxes have no set letter; the seed gives them one (e.g. SCH-A, TTR-A). OK for the sticker to be the only label? [yes]
7. Two boxes each of Ramen Fury and Throw Throw Burrito are labelled "A"; the second in the weigh-in list became B
   (RMF-B, TTB-B; the crew can tell them apart by weight with the private file). Crew relabel those boxes "B" when
   stickering? [yes]
8. ~~Weights in the public repo?~~ Answered by lead ruling L-01: real weights only in gitignored `private/`.

## Next action
- User: create the GitHub repo, then follow `docs/07-release/deploy-runbook.md`; send the `/exec` URL.
- Lead: keep a copy of `private/` somewhere safe (it is the only home of the real weights and the prototypes); add the
  remote, push, confirm CI + Pages go green; send the user `seed.xlsx` built locally (prints "private/weights.csv");
  tag `step-1-complete` after the phone test. Then dispatch step ② (borrow, first time, consent, write access, 409 race).
