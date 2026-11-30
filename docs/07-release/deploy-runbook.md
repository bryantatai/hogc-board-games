# Deploy runbook: step ① (a sticker opens the app and shows real Sheet data)

For: Bryan (maintainer). Time: about 30 minutes the first time. You need: the Google account that will own the
Sheet (your own for staging), the GitHub repo `bryantatai/hogc-board-games`, and Telegram with @BotFather.

Nothing here costs money. The only secret is the **bot token**: it goes straight from BotFather into Apps Script
(step 3) and nowhere else: not in chat, email, screenshots, the repo or to Claude.

## 0. Get the two files

- `seed.xlsx` (the starting Sheet, with the **real** expected weights): ask Claude to send it. It is built on the
  maintainer's machine from `private/weights.csv`, which never goes into the repo; `npm run seed` must print
  "Weights: private/weights.csv (real weights)". Keep the file private and delete your downloaded copy after step 1.
  (A seed built without the private file has fake sample weights: never use that for the real Sheet.)
- `Code.gs` (the backend): GitHub → the repo → **Actions** → **CI** → the latest green run → **Artifacts** →
  download **deploy-files**, or ask Claude to send it.

## 1. Make the Google Sheet

1. Open [Google Drive](https://drive.google.com) → **New** → **File upload** → choose `seed.xlsx`.
2. Right-click the uploaded file → **Open with** → **Google Sheets**.
3. In the Sheet: **File** → **Save as Google Sheets**. A new Google Sheet opens. Rename it, e.g.
   "HOGC Board Games (staging)". You can delete the uploaded `seed.xlsx` afterwards.
4. Check you see 10 tabs at the bottom: Games, Copies, Members, Loans, ReturnAttempts, StatusEvents, Reminders,
   Crew, Settings, Health. Games has 68 rows, Copies has 110.

Rules for editing the Sheet by hand: don't rename tabs or header cells (row 1). Moving columns is fine.

## 2. Add the backend to the Sheet

1. In the Google Sheet: **Extensions** → **Apps Script**. A new tab opens with a file called `Code.gs`.
2. Click the project name at the top ("Untitled project") and call it **HOGC Board Games API**.
3. Select everything in `Code.gs` and delete it. Open the `Code.gs` you downloaded in a text editor, copy all of it,
   and paste it in.
4. Click **Save** (the disk icon).

## 3. Settings and the bot token

1. In Apps Script, click **Project Settings** (the gear on the left).
2. **Time zone**: choose **(GMT+08:00) Singapore**.
3. Scroll to **Script properties** → **Add script property**:

   | Property | Value |
   |---|---|
   | `BOT_TOKEN` | In Telegram, open @BotFather → `/mybots` → **@hogc_boardgames_bot** → **API Token**. Copy it and paste it straight into this box. Never send it to anyone. |
   | `DRIVE_FOLDER_ID` | Leave out for now (needed in step ③ for return photos). |
   | `SHEET_ID` | Leave out. The script uses the Sheet it is attached to. |

4. Click **Save script properties**.

## 4. Publish the backend as a web app

1. Top right: **Deploy** → **New deployment**.
2. Click the gear next to "Select type" → **Web app**.
3. Description: `step 1`. **Execute as: Me**. **Who has access: Anyone**.
4. Click **Deploy** → **Authorize access** → pick your Google account. Google warns that it "hasn't verified this
   app" (it's your own script): click **Advanced** → **Go to HOGC Board Games API (unsafe)** → **Allow**.
5. Copy the **Web app URL**. It ends in `/exec`.
6. Check it: paste the URL into a browser. You should see
   `{"ok":true,"service":"hogc-board-games","schema":1,"bot_token":"set"}`.
   If it says `"bot_token":"missing"`, redo step 3.

"Execute as: Me" means the script reads the Sheet as you. Members never get access to the Sheet itself.
If this is a Google Workspace account and "Anyone" is not offered, the admin has blocked public web apps: use a
personal Google account for staging and tell Claude.

## 5. Tell the app where the backend is

The `/exec` URL is not a secret. Either:

- send it to Claude, who puts it in `web/public/config.json` and pushes, or
- edit `web/public/config.json` on GitHub (pencil icon) so it reads
  `{ "apiUrl": "https://script.google.com/macros/s/…/exec" }` and commit to `main`, or
- GitHub → **Settings** → **Secrets and variables** → **Actions** → **Variables** tab → **New repository variable**:
  name `APPS_SCRIPT_URL`, value the URL. This overrides `config.json` on the next Pages deploy.

## 6. Turn on GitHub Pages

1. GitHub → the repo → **Settings** → **Pages**.
2. **Build and deployment** → **Source**: **GitHub Actions**.
3. Go to **Actions** → **Pages** → **Run workflow** (or push anything to `main`). When it's green, the app is at
   `https://bryantatai.github.io/hogc-board-games/`.

## 7. Point the bot at the app

1. In Telegram: @BotFather → `/mybots` → **@hogc_boardgames_bot** → **Bot Settings** → **Configure Mini App**.
2. **Main Mini App** → enable it → URL: `https://bryantatai.github.io/hogc-board-games/`.
3. Leave the origin protection setting on.

(BotFather's menus move around sometimes. If a name differs, look for "Mini App" settings in the BotFather app.)

## 8. Test on a phone

| Do | You should see |
|---|---|
| Open `https://bryantatai.github.io/hogc-board-games/c/CDN-B` in the phone's browser (or scan a QR of it) | Telegram opens the bot's app: **Codenames**, "Available · 1 of 1", "Shelf ?", "End of day", and a grey **Borrow (step 2)** button |
| Open `…/c/cdn-b` (lower case) | The same copy |
| Open `…/c/ZZZ-9` | "We don't know this sticker" |
| Open the bot in Telegram → **Open app** (no sticker) | "Scan a sticker to borrow" with a **Scan a sticker** button; scanning a sticker QR opens that copy |
| Open `https://bryantatai.github.io/hogc-board-games/` in a desktop browser | "Open in Telegram" |
| Optional: add yourself to the **Crew** tab (`tg_id` = your Telegram user id, `name`, `role` = `crew` or `ic`, `active` = TRUE), then reopen the app | A yellow **Crew** badge in the header |

To find your Telegram user id, message @userinfobot in Telegram (it replies with your id).

## Updating the backend later (same URL)

When Claude sends a new `Code.gs`:

1. Apps Script → `Code.gs` → select all → paste the new file → **Save**.
2. **Deploy** → **Manage deployments** → select the active deployment → **Edit** (pencil) → **Version**:
   **New version** → **Deploy**.

The `/exec` URL stays the same, so nothing else changes. Don't use **New deployment** again: that makes a new URL,
and the app would keep using the old one.

The Mini App updates itself: every push to `main` redeploys GitHub Pages.

## When a new version needs new Google permissions

Some steps add a permission (step ③: Drive, for return photos; step ④: sending Telegram messages and running scheduled jobs). After Claude deploys such a version, every request
fails until you approve it once:

1. Open the Apps Script project → in the toolbar, pick the function **authorize** → **Run**.
2. Google asks for the new permission (it warns the app isn't verified: **Advanced** → **Go to … (unsafe)** → **Allow**).
3. The log shows `OK: Sheet readable (…), photo folder …`. A private folder "HOGC Board Games: return photos (private)"
   now exists in your Drive. From step ④ it also (re)installs the three jobs: sendQueued (every minute), remindDueTonight
   (22:00) and remindOverdue (09:00); see Apps Script → Triggers.

## If something is wrong

| The app or check shows | Likely cause | Fix |
|---|---|---|
| "Not set up yet" | `config.json` still has the placeholder, or the URL is mistyped | Step 5 |
| "Please reopen the app" | Wrong or missing `BOT_TOKEN`, or the app was left open over 24 h | Step 3 (paste the token again), then close and reopen the app |
| "Couldn't load" | The web app isn't shared with "Anyone", or the new version wasn't deployed | Step 4, or "Updating the backend" |
| Health check: `The Sheet has no "Settings" tab` (or a missing column) | A tab or header was renamed | Put the name back exactly as in step 1 |
| `…/c/CDN-B` shows a GitHub 404 page | Pages isn't on yet, or the Pages workflow hasn't run | Step 6 |
| Anything else | Apps Script → **Executions** (left menu) shows each request and its error | Send Claude the error text (never the token) |
