# Handoff to Claude Code (30 Nov 2026)

You are picking up a build that started in a claude.ai cloud session. Read **PROGRESS.md → SPEC.md → CLAUDE.md**
before anything else. Decisions are in `docs/00-delivery/decision-log.md`.

## Where things stand
- Step ① (foundation + walking skeleton) is built and tested locally: `npm ci && npm run typecheck && npm run lint &&
  npm test && npm run build` all pass (182 tests). Nothing has been deployed yet. There is no remote yet.
- Git history is clean of real weights (lead ruling L-01). Keep it that way.

## Private files (never commit)
- Unzip `hogc-private-backup.zip` **into this folder** so you get `private/weights.csv` and `private/design/*`.
  `private/` is gitignored. `npm run seed` must print "Weights: private/weights.csv (real weights)".
- `backend/dist/seed.xlsx` built from it contains real weights: never commit it or upload it anywhere public.

## Agreed with the product owner (Bryan)
- Repo: `bryantatai/hogc-board-games`, **public** (free GitHub Pages needs public; no secrets or real weights in it).
- Google account: Bryan's **personal** account for staging; move to the Helpdesk account before the pilot (PO-13).
- Bot: `@hogc_boardgames_bot`. The **bot token is never typed into chat or files**: Bryan pastes it himself into
  Apps Script → Project Settings → Script properties → `BOT_TOKEN`.

## Deploy plan with clasp (replaces the manual paste in docs/07-release/deploy-runbook.md steps 1–4)
1. `gh repo create bryantatai/hogc-board-games --public --source . --push` (check `git log` first; history is clean).
2. Bryan turns on the Apps Script API at https://script.google.com/home/usersettings and runs `npx @google/clasp login`
   once (browser approval). `.clasprc.json` and `.clasp.json` are gitignored; keep them out of git.
3. Sheet: upload `backend/dist/seed.xlsx` to Drive converted to a Google Sheet (or ask Bryan to do it via the
   runbook step 1). Then either bind the script to it (`clasp create --type sheets --parentId <sheetId>` style) or
   create a standalone script and set the `SHEET_ID` script property.
4. Add `backend/appsscript.json` (timeZone `Asia/Singapore`, runtimeVersion `V8`, webapp
   `executeAs: USER_DEPLOYING`, `access: ANYONE_ANONYMOUS`), push `backend/dist/Code.gs`, create ONE deployment and
   reuse it for every later version (`clasp deploy -i <deploymentId>`), so the `/exec` URL never changes.
5. Bryan adds `BOT_TOKEN` in Script properties. Check `GET <exec URL>` returns `"bot_token":"set"`.
6. Put the `/exec` URL in `web/public/config.json`, push; GitHub → Settings → Pages → Source: GitHub Actions.
7. Bryan: BotFather → /mybots → @hogc_boardgames_bot → Bot Settings → Configure Mini App → Main Mini App →
   `https://bryantatai.github.io/hogc-board-games/`.
8. Phone test (Bryan): open `https://bryantatai.github.io/hogc-board-games/c/CDN-B`. Then tag `step-1-complete` and
   start step ② (Borrow) per SPEC.md §8.

## Reference
- Telegram Mini App best practices: `docs/reference/telegram-mini-app-creator-SKILL.md` (also saved as a skill).
- Design: `design/FINAL-DESIGN-SPEC.md` (§0a and §0), `design/shots/member/`, full prototypes in `private/design/`.
- October pilot domain code and Sheet contract: `docs/reference/oct-pilot/` (background only).
