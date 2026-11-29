# CLAUDE.md: how to build HOGC Board Games

Telegram Mini App for the HOGC Helpdesk board game library. Read PROGRESS.md first, then SPEC.md.

## Stack
- `web/`: Vite + Preact + strict TypeScript. A static build deployed to GitHub Pages by `.github/workflows/pages.yml`.
- `backend/`: Google Apps Script (V8). TypeScript in `backend/src`, bundled by esbuild into `backend/dist/Code.gs`
  (a global IIFE exposing `doGet`, `doPost` and the trigger functions). Deployed by the maintainer.
- `shared/`: the pure domain core (no DOM, no Apps Script APIs), imported by both.
- Tests: Vitest (unit, contract with fake Apps Script services, DOM), Playwright (phone profiles, mock API).
- Node 22; exact dependency pins ≥ 2 weeks old; lockfile committed.

## Commands
- `npm ci` · `npm run dev` (web on :5173 with `?mock=1`) · `npm test` · `npm run typecheck` · `npm run lint`
- `npm run build` (web + backend bundle) · `npm run e2e` (Playwright, mock API)
- `npm run seed` (writes `backend/dist/seed.xlsx` from `data/*.csv`)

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
- Use publisher box art.
- Run `playwright install` (Playwright is pre-installed).
- Add dependencies without a reason in PROGRESS.md.
