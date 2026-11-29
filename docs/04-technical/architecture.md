# Architecture (step ①: foundation + walking skeleton)

A QR sticker opens Telegram, Telegram opens the Mini App (a static site on GitHub Pages), and the Mini App asks the
Apps Script web app, which reads the Google Sheet. No server of our own, no secrets in the repo, $0.

```mermaid
flowchart LR
  QR["QR sticker<br/>…/hogc-board-games/c/CDN-B"] -->|phone camera| Redirect["GitHub Pages<br/>c/CODE/index.html or 404.html"]
  Redirect -->|"t.me/hogc_boardgames_bot?startapp=c_CDN-B"| TG["Telegram app"]
  TG -->|opens Main Mini App| App["Mini App (GitHub Pages)<br/>Vite + Preact + TypeScript"]
  App -->|"POST text/plain {action, initData, requestId, payload}"| GAS["Apps Script web app<br/>doPost / doGet (Code.gs)"]
  GAS -->|"tabs by name, columns by header"| Sheet[("Google Sheet<br/>Games · Copies · Members · Loans …")]
  GAS -.->|"step ③: return photos"| Drive[("Private Drive folder")]
  GAS -.->|"step ④: reminders"| BotAPI["Telegram Bot API"]
  Props["Script Properties<br/>BOT_TOKEN · SHEET_ID · DRIVE_FOLDER_ID"] --- GAS
```

## How a request works

1. The phone camera reads `https://bryantatai.github.io/hogc-board-games/c/CDN-B`. GitHub Pages serves the pre-built
   `c/CDN-B/index.html` (or `404.html` for lower-case or newer codes), which jumps to
   `https://t.me/hogc_boardgames_bot?startapp=c_CDN-B`.
2. Telegram opens the Mini App with signed `initData` (who the person is) and `start_param = c_CDN-B`.
   `web/src/tg.ts` captures both once at start-up, calls `ready()` / `expand()` and sets the colours.
3. The app POSTs to the Apps Script `/exec` URL (from `web/public/config.json`) with no Content-Type header, so the
   browser sends `text/plain` and skips the CORS preflight that Apps Script can't answer. Apps Script replies through
   a redirect to `script.googleusercontent.com`; `fetch` follows it.
4. `doPost` checks the `initData` HMAC with the bot token from Script Properties (≤ 24 h old for reads, ≤ 1 h for
   writes), then runs the action and returns JSON.

## API envelope

| | Shape |
|---|---|
| Request | `POST <exec URL>` body `{"action":"copy.get","initData":"<raw>","requestId":"r-…","payload":{"code":"CDN-B"}}` |
| Success | `{"ok":true,"data":{…}}` |
| Failure | `{"ok":false,"code":"unauthorized" \| "forbidden" \| "conflict" \| "not_found" \| "invalid" \| "busy" \| "error","message":"…"}` |
| Health | `GET <exec URL>` → `{"ok":true,"service":"hogc-board-games","schema":1,"bot_token":"set"}` |

Order of checks: body is JSON with an `action` → sign-in (else `unauthorized`) → known action (else `invalid`) →
payload (else `invalid`) → run. Unexpected errors are logged in Apps Script (Executions) and answered as `error`.

Actions in step ①:

| Action | Payload | Data |
|---|---|---|
| `session` | `{}` | `{member: boolean, role: "member" \| "crew" \| "ic"}` (role from the Crew tab) |
| `copy.get` | `{code}` | `{code, title, gameId, status: "free" \| "out" \| "missing" \| "inactive", availableCount, totalCount, shelf, outWithInitials?, mine, players, minutes, mood}` |

Members never receive `weight_g`, `tolerance_g` or other members' names (initials only); Inactive copies are
`not_found` for members. Views copy fields one by one (`shared/views.ts`), and a contract test serialises every
member-facing response to prove it.

## Folder map

| Path | What |
|---|---|
| `shared/` | Pure domain core, no DOM and no Apps Script: codes, catalogue builder, initData check (crypto passed in), Sheet contract (`rows.ts`), views, the action dispatcher (`actions.ts`) |
| `backend/src/` | Apps Script glue: `main.ts` (doGet/doPost), `auth.ts` (Utilities HMAC), `sheet.ts` (tabs by name, columns by header, formula guard, plain-text format, script lock), `db.ts`, `config.ts` (Script Properties), `gas.d.ts` |
| `backend/test/` | Contract tests: the built `backend/dist/Code.gs` runs in a Node `vm` with fake SpreadsheetApp, Utilities, LockService, PropertiesService, ContentService (DriveApp and UrlFetchApp throw if touched) |
| `web/src/` | The Mini App: `tg.ts` (Telegram bridge, every feature gated by `isVersionAtLeast`), `api.ts` (client, typed results, 3 s / 15 s saving states), `app.tsx` (screens in a state variable, no URL routing), `screens/`, `components/`, `copy.ts` (all wording), `styles.css` |
| `web/src/tg-mock.ts`, `web/src/mock-api.ts` | Dev only (`?mock=1` on localhost): fake Telegram and an in-memory API that runs the same `shared/actions.ts` dispatcher. Dropped from production builds (checked by `scripts/check-dist.ts`) |
| `web/public/` | `config.json` (Apps Script URL, not secret) and `404.html` (sticker redirect for any code) |
| `web/e2e/` | Playwright on a 390×844 Chromium phone against the mock |
| `scripts/` | `build-backend.ts` (esbuild → `Code.gs`), `seed.ts` (→ `seed.xlsx`), `weights-file.ts` (which weights file), `sticker-pages.ts`, `check-dist.ts`, `write-config.ts` |
| `data/` | `games.csv` and `weights.sample.csv` (same games, sets and boxes as the real weigh-in, with **fake** weights) |
| `private/` (gitignored, local only) | `weights.csv` (real expected weights) and `design/` (full prototypes, which embed real weights). Never committed: lead ruling L-01 |
| `design/` | `FINAL-DESIGN-SPEC.md` and `shots/member/` (prototype screenshots without weights) |
| `.github/workflows/` | `ci.yml` (typecheck, lint, tests, builds; uploads `Code.gs` + `seed.xlsx`), `pages.yml` (deploys `web/dist`) |

## Decisions worth knowing

- **One dispatcher, two hosts.** `shared/actions.ts` is called by Apps Script (`doPost`) and by the dev mock API, so
  the mock can't drift from the real rules.
- **The bundle.** esbuild builds an IIFE that sets `var __app`; the build appends `function doGet(e){…}` and
  `function doPost(e){…}`, because Apps Script only sees plain top-level functions. Add trigger functions to
  `ENTRY_POINTS` in `scripts/build-backend.ts`.
- **Codes.** `game_id` is a 3-character prefix made from the title (rule in `shared/codes.ts`); a copy code is
  `game_id-set_letter`. Boxes with no set letter got the first free letter. Codes are made once and then live in the
  Sheet; a snapshot test fails if the seed would change any printed code.
- **Plain text in the Sheet.** Every non-number column is formatted `@` (in the seed, and by `appendRows` on every
  write) so "2-5" or an ISO timestamp never turns into a date.
- **Content Security Policy** (production `index.html`): only our own files, `telegram.org` (script) and
  `script.google.com` / `script.googleusercontent.com` (API).
- **Fonts** are self-hosted from `@fontsource` (Anton, Plus Jakarta Sans 400/600/800, Latin only).
- **Real weights stay off GitHub** (L-01). `npm run seed` reads `private/weights.csv` when present (it prints which
  file it used); tests, Playwright and CI always use `data/weights.sample.csv` (`HOGC_WEIGHTS=sample`). Sticker pages are
  built from the sample's boxes, which match the real file (a local test checks this when the private file exists).
