# Team brief: HOGC Board Games (Lean mode)

- **Project:** /home/claude/hogc-board-games (git repo; remote added when `bryantatai/hogc-board-games` exists).
- **Read first:** PROGRESS.md → SPEC.md → CLAUDE.md. Design: `design/FINAL-DESIGN-SPEC.md` §0a/§0 and the two
  prototype HTML files in `private/design/` (behaviour and look references; port their CSS, tokens and markup). They
  embed real weights, so they are local only and never committed (lead ruling L-01); `design/shots/member/` has
  weight-free screenshots.
- **Weights:** real expected weights live only in `private/weights.csv` (gitignored). Code, tests and CI use
  `data/weights.sample.csv` (fake weights, same boxes). Never write a real weight into code, tests, docs or commits.
- **Reuse:** `docs/reference/oct-pilot/domain/*.ts` (October pilot domain rules with tests: codes, return rules,
  time rules, formula guard, stickers). Port what fits; the October Sheet contract
  (`docs/reference/oct-pilot/integration-spec.md`) is background, not binding — SPEC.md §6 wins.
- **Telegram facts:** Mini App rules (initData HMAC, `showScanQrPopup`, `requestWriteAccess`, MainButton/BackButton,
  theme and viewport CSS vars, Bot API 10.2 origin hardening) are summarised in the `telegram-mini-app-creator`
  skill. The key points are pasted into each task card.
- **Environment rules:**
  - Never run `playwright install`. Never commit, push or contact anyone unless the task card says so.
  - Never handle the bot token.
  - Ports: web dev :5173, Playwright :5174.
  - Put `timeout` on long commands.
- **Folders:** `web/`, `backend/`, `shared/`, `scripts/`, `docs/04-technical/` (developer notes),
  `docs/05-test/` (QA), `docs/07-release/` (runbooks).
- **Return format:** Produced · Key decisions · Checks run (command → result) · Open user questions (with defaults)
  · Requests to other roles.
