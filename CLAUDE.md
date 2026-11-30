# CLAUDE.md: how to build HOGC Board Games

Telegram Mini App for the HOGC Helpdesk board game library. Read PROGRESS.md first, then SPEC.md.

Design: `design/FINAL-DESIGN-SPEC.md` §0a/§0, the screenshots in `design/shots/member/`, and the full prototypes in
`private/design/` (member, crew, kit-data). The prototypes embed real weights, so they are local only: gitignored,
never committed (lead ruling L-01). If `private/` is missing on a machine, ask the lead for it.

## Stack
- `web/`: Vite + Preact + strict TypeScript. A static build deployed to GitHub Pages by `.github/workflows/pages.yml`.
- `backend/`: Google Apps Script (V8). TypeScript in `backend/src`, bundled by esbuild into `backend/dist/Code.gs`
  (a global IIFE exposing `doGet`, `doPost` and the trigger functions). Deployed by the maintainer.
- `shared/`: the pure domain core (no DOM, no Apps Script APIs), imported by both.
- Tests: Vitest (unit, contract with fake Apps Script services, DOM), Playwright (phone profiles, mock API).
- Node 22; exact dependency pins ≥ 2 weeks old; lockfile committed.

## Commands
- `npm ci` · `npm run typecheck` (browser, Apps Script and Node configs) · `npm run lint`
- `npm test` (Vitest; builds `backend/dist/Code.gs` first, so contract tests run the deployable file)
- `npm run dev` → `http://localhost:5173/hogc-board-games/?mock=1#tgWebAppStartParam=c_CDN-B` (fake Telegram + mock
  API). Mock options: `&theme=dark`, `&tgv=6.0`, `&as=crew`, `&as=new` (first time), `&delay=4000`,
  `&scan=<sticker URL>`, `&race=CDN-B` (someone takes it first), `&pm=0` (bot can't message yet), `&wa=deny`.
- `npm run build` (web → `web/dist` + checks in `scripts/check-dist.ts`; backend → `backend/dist/Code.gs`)
- `npm run e2e` (Playwright on :5174, mock API) · `npm run screens` (same, and saves screenshots to
  `docs/04-technical/screens-step<N>/`). On a machine without Playwright's Chromium, `PW_CHANNEL=msedge` uses Edge.
- `npm run deploy:backend` (build, `clasp push`, redeploy the one web app deployment; needs `clasp login`). If the
  version uses a new Google service, the maintainer must run `authorize` once in the editor (runbook).
- `npm run seed` (writes `backend/dist/seed.xlsx` from `data/games.csv` + `private/weights.csv`, or the fake
  `data/weights.sample.csv` when the private file is missing; it prints which). Tests, Playwright and CI always use
  the sample (`HOGC_WEIGHTS=sample`).
- Scripts are `.ts` files run directly by Node (≥ 22.18 strips types); imports use `.ts` extensions.

## Conventions
- Columns by header name, tabs by exact name. Timestamps are ISO text with `+08:00`. Dates and "end of day" are in
  Asia/Singapore.
- Every write takes the script lock, re-reads, checks, writes and releases. Every write carries a `request_id`.
- API: POST `text/plain` JSON `{action, initData, requestId, payload}` → `{ok:true,data}` or
  `{ok:false,code,message}`. Codes: `unauthorized`, `forbidden`, `conflict`, `not_found`, `invalid`, `busy`, `error`.
- Copy text lives in `web/src/copy.ts` (≤ 12 words a screen). Telegram features are gated with `isVersionAtLeast`.
- Members never receive expected weights, tolerances or other members' names (initials only). Test this.

## Don't
- Commit secrets. The bot token lives only in Apps Script Script Properties. Never ask for it or print it.
- Put real member data in the repo, fixtures or logs.
- Serve the Mini App UI from Apps Script HtmlService (origin hardening, Bot API 10.2).
- Download, store or commit cover images. Publisher covers load by URL only (data/games.csv cover_url; PO, 1 Dec 2026,
  replacing PO-09); a crew box photo wins; the generated title cover is the fallback.
- Run `playwright install` (Playwright is pre-installed).
- Add dependencies without a reason in PROGRESS.md.
- Commit real weights or anything under private/. That includes writing a real weight into code, tests, fixtures,
  docs, screenshots or commit messages (members could look it up and game the return check, PO-02).
