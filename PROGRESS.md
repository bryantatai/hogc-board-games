# Build progress: HOGC Board Games · Current step: ① foundation + walking skeleton · Last good state: none yet

## Done (verified)
- [x] Phase 0: SPEC.md, decision log, CLAUDE.md, design references, seed data copied (29 Nov 2026)

## In progress
- Step ①: scaffold, CI, Telegram bridge + mock API, Apps Script bundle with initData validation and `copy.get`,
  seed Sheet generator, deploy runbook.

## Decisions made without the user
| Date | Decision | Reasoning | Revisit? |
|---|---|---|---|
| 29 Nov | Preact + Vite + TS for the Mini App | Small bundle for Telegram's webview, React-like for future maintainers | No |
| 29 Nov | Apps Script backend written in TS and bundled | Unit-testable domain, one pasteable Code.gs | No |
| 29 Nov | Crew mode inside the same Mini App (role from the Crew tab) | One app to maintain, Telegram identity for crew too; the Sheet stays the bulk-edit tool | Ask user (G0 Q1) |
| 29 Nov | Public repo | Free GitHub Pages needs a public repo; nothing secret in it | If the user has GitHub Pro |

## Blocked
- Repo `bryantatai/hogc-board-games` not created yet (user is creating it). Work happens locally until then.

## Open questions for the user (defaults in brackets)
1. Crew view inside the Telegram app? [yes, plus the Sheet for bulk edits]
2. Are some borrowers under 18? [assume yes: least data, privacy note approved by the IC before the pilot]
3. Members without Telegram? [crew borrow for them]
4. Staging on your own Google account first? [yes]
5. Success measures M1–M5 in SPEC.md OK? [yes]

## Next action
- Dispatch the developer agent for step ① with the task card in `context/TEAM-BRIEF.md`.
