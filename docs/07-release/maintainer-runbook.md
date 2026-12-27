# Maintainer runbook: running the board game library day to day

For: the maintainer (Bryan) and the Helpdesk IC. First-time setup is in `deploy-runbook.md`.

## Where things live

| What | Where |
|---|---|
| All data | The Google Sheet ("HOGC Board Games (staging)" until the move to the Helpdesk account) |
| Return photos | Drive folder "HOGC Board Games: return photos (private)", deleted after 30 days |
| The app | `https://bryantatai.github.io/hogc-board-games/` (GitHub Pages; every push to `main` redeploys) |
| The server | Apps Script project "HOGC Board Games API" (bound to the Sheet) |
| Scheduled jobs | Apps Script → Triggers: `sendQueued` (every minute), `remindDueTonight` (22:00), `remindOverdue` (09:00), `dailyHousekeeping` (03:00) |
| Bot messages sent | Reminders tab: `sent …`, `skipped: …` or `error: …` per message |
| Daily counts | Health tab (one row per day, counts only) |

## The Sheet

The **Guide** tab explains every tab. Hover a header cell for what the column means. Drop-downs and tick boxes guard the
fields that only take certain values. Grey **↳ … (auto)** columns (game title, borrower, CG) fill themselves: don't type in
them. Loans rows turn red (overdue), yellow (due today) or orange (crew check). To re-apply the layout after big hand
edits: Apps Script → run **tidySheet**. Box photos for `box_photo_file_id` must be images inside the app's photo folder
("HOGC Board Games: return photos (private)").

## Common jobs

Crew have picture guides and common questions in the app: Dashboard → **Help**. Past loans: Recent → **See all**.

**Add a crew member.** An IC opens Dashboard → **⚙️** and types their name. Used the app before: **Add**. Never used it: **Make a
link** and send it to them; it works once, for 7 days, and must be opened in Telegram. Remove: **⚙️** → **Remove**.
In the Sheet, an open link is a Crew row whose `tg_id` starts with `invite-`; leave it alone.

**Add or remove an IC.** Only in the Sheet: Crew tab, `role` = `ic`, `active` = TRUE (or untick it).

**Find a game ID.** Sheet → **Games** tab, first column (`game_id`). It is also the start of the sticker code: CDN in CDN-B.

**Download QR stickers.** Dashboard → Games → the game → **Download QR stickers** (also shown right after adding a game).
It opens a page in the browser: **Download PDF**, A4, 8 stickers a page. Print at 100%, not "fit to page".

**A return says "Crew will check".** Crew dashboard → Crew checks → View photos → All good (back on the shelf) or Pieces
missing (copy becomes Missing). When pieces turn up: dashboard → Games → the game → that copy → **Found it, back on shelf**.

**Record shelves and weights.** Dashboard → Games → tap a game → on each copy type the shelf (e.g. B3) and the weight →
Save (one Save per copy). The **No shelf** and **Not weighed** chips above the list show what is left. Members see the shelf
on "Where is it" and "Put it back on shelf".

**Take a copy out of use.** Same place → **Take out of use** (hidden from members; Inactive in the Sheet) or **Mark
missing** → pick or type a reason → confirm. **Back in use** / **Found it, back on shelf** reverses it.
Every change is logged in StatusEvents.

**Lend to someone without Telegram.** Open the copy (scan) as crew → "Lend to someone without Telegram" → name + CG.
Anyone can return it by scanning.

**Moments.** Members share a photo + caption of a game night; it waits under Crew dashboard → Moments to approve.
Approve (shows on the game page, initials only) or Hide (photo deleted overnight).

**Borrowing limits.** Settings rows (add if missing): `max_games_per_borrow` and `max_open_loans` (games one member may have out at once; crew are not limited): `none` = no limit, or type a number;  and `max_loan_days` (how far ahead
people may pick a return day; default 7).

**Featured games.** Settings tab: add a row `featured` with game ids, e.g. `CDN, TTB, AVL` (crew picks, in order).
Leave it out to feature the most borrowed games.

**Approve videos.** Dashboard → Games → **Videos to check** chip → tap a game → Videos → ▶ Watch → tick **Watched and
OK**. Only ticked videos show.

**Print stickers.** On the maintainer PC: `npm run stickers` (all copies) or `npm run stickers SPL-A SPL-B` →
`docs/stickers/stickers.pdf`. Test kit for dry runs: `npm run test-kit` → `docs/test-kit/`.

**Add a game.** Crew dashboard → Games → ➕ Add a game: title, players, minutes, mood, hook line, then each copy's shelf
and weight → Save. The app makes the codes and shows the QR stickers to screenshot or print (or `npm run stickers CODE…`).

**Box photos.** Dashboard → Games → tap a game → Box photo → Take photo / Choose from gallery. It replaces the publisher
cover everywhere. Games without a good publisher cover (Secret Hitler, the Unos, Apples to Apples, Decrypto) need one.

## When something is wrong

| Symptom | Check |
|---|---|
| Every action fails after a deploy | A new permission is needed: Apps Script → run **authorize** (deploy-runbook "new permissions") |
| No bot messages | Reminders tab results; the member's write_access must be `allowed`; Triggers list has `sendQueued` |
| "Please reopen the app" | Telegram sign-in older than 1 hour for a change: close and reopen the app |
| A copy is stuck "Crew is checking" | Resolve it on the dashboard (Crew checks) |
| Anything else | Apps Script → Executions shows each request and its error (never send anyone the bot token) |

## Deploying a change (maintainer PC)

`npm ci && npm run typecheck && npm run lint && npm test && npm run build`, then `npm run deploy:backend` (same /exec
URL) and push to `main` (Pages redeploys). Never commit `private/` or `backend/dist/seed.xlsx`.
