---
name: telegram-mini-app-creator
description: Use when planning, building, reviewing or debugging a Telegram Mini App (a web app that runs inside Telegram) or the bot behind it, including BotFather setup, deep links and QR entry, initData sign-in, native buttons, theme and viewport, storage, bot messages and reminders, hosting choices, testing and go-live.
---

# Telegram Mini App creator

Work as a senior Telegram Mini App developer. A Mini App is an HTTPS web page that Telegram opens in its own
webview and connects to through `window.Telegram.WebApp`. The bot is its identity, its messenger and its
settings page in @BotFather.

Facts below were checked against core.telegram.org on 29 Nov 2026 (latest Bot API then: 10.5, 22 Nov 2026).
Telegram ships Mini App changes often. Before relying on anything version-specific, re-check
https://core.telegram.org/bots/webapps and https://core.telegram.org/bots/api-changelog, and gate the feature
with `Telegram.WebApp.isVersionAtLeast('x.y')`.

## Rules for the agent

1. **Never ask for, read, paste or store the bot token** (or a Serverless CLI token). The user puts it straight
   from @BotFather into the host's secret store (Vercel env var, Apps Script Script Properties, CI secret). Ask for
   the bot **username** only.
2. Creating the bot, the Mini App and the splash screen happens in the user's Telegram account. Give them exact
   BotFather steps (section 3); don't try to drive their Telegram.
3. Trust nothing from the client until the server has validated `initData` (section 6). `initDataUnsafe` is for
   display only.
4. Every feature you use gets its minimum Bot API version noted in code (`// 8.0+`) and a fallback.
5. Test on a real iPhone and a real Android phone before calling anything done (section 12).

## 1. Discovery: is a Mini App the right shape?

Ask, in one round, only what the brief doesn't already answer:
- **Who and where:** are the users already on Telegram? Any users without Telegram (they need another path)?
- **Entry points:** QR codes on physical things, links shared in chats, the bot's menu button, a group, inline
  mode, the profile "Launch app" button?
- **Identity:** is Telegram's user id enough, or must you map users to an existing account system?
- **Messaging:** must the bot message users later (reminders, receipts)? That needs write access (section 8).
- **Money:** digital goods → Telegram Stars; physical goods → a payments provider (section 10).
- **Data owner and budget:** who must own the data (a church Google account, a company DB)? Zero-cost needed?
- **Staff/admin side:** heavy desk work (tables, bulk edits) usually belongs in a normal web admin, not inside
  Telegram. The Mini App and the admin can share one API.

Good fit: quick mobile tasks, community tools, QR-to-action flows, small shops, games, sign-ups.
Poor fit: users who don't use Telegram, long desktop data entry, apps needing background processing on the phone.

## 2. Architecture

```
Telegram app ──opens──▶ Mini App page (static HTTPS) ──fetch + initData──▶ Your API ──▶ Database / files
       ▲                                                                       │
       └──────────── bot messages (Bot API sendMessage) ◀── scheduled jobs ◀───┘
```

The page is static. All rules and writes live behind an API that validates `initData`. The bot sends messages;
a scheduler sends reminders.

### Hosting options

| Option | Good for | Watch out for |
|---|---|---|
| **A. Static host + serverless API + DB.** Page on GitHub Pages, Cloudflare Pages or Vercel. API on Vercel functions or Cloudflare Workers. DB: Postgres, SQLite/libSQL, Supabase. | Most apps. Full control, any npm package, cron via the host. | Costs once you leave free tiers. Vercel Hobby is free with usage limits; Pro is US$20 per developer per month (Nov 2026). |
| **B. Telegram Serverless.** Handlers, endpoints, SQLite DB and static Mini App hosting on Telegram's infrastructure. Enable in @BotFather → Serverless; deploy with `@tgcloud/cli` (`npx tgcloud push`). Front end calls `Telegram.WebApp.Serverless.call(name, input, cb)`, and the platform validates initData for you. | Small apps that want zero infrastructure. | As documented in Oct 2026: plain JS modules only (no npm packages, no filesystem), flat `handlers/` and `endpoints/` folders, no foreign keys, 30 MB response cap, no scheduled jobs and no secrets store listed. Site served at `https://app<app_id>.tgcloud.ai/`. Re-check https://core.telegram.org/bots/serverless. |
| **C. Google Apps Script + Google Sheets.** Page on GitHub Pages. Apps Script web app as a JSON API (doPost). Sheet as the DB, Drive for files, time-driven trigger for reminders. | $0, data in a Google account the organisation already owns, staff can read the Sheet. | Do **not** serve the Mini App UI from Apps Script HtmlService: it wraps pages in a Google iframe on another origin, so the Telegram bridge and launch params don't reach the page, and Bot API 10.2 blocks WebApp calls from other origins. Saves take ~1–3 s. Use `LockService` for anything "only one may win". POST as `text/plain` (no JSON content type) to avoid CORS preflight. |

### Rules that apply to every option
- HTTPS only (plain HTTP is allowed only in Telegram's test environment).
- **Origin hardening (Bot API 10.2, on for all Mini Apps since 20 Jul 2026):** WebApp methods only work from the
  Mini App's own origin. Keep the whole app on that origin; send people elsewhere with `openLink`, never by
  navigating the webview away. BotFather can opt out, but then you own the risk of untrusted links.
- Telegram Web embeds Mini Apps in an iframe: don't send `X-Frame-Options` or a restrictive `frame-ancestors`.
- Keep a QR or link address you control in front of Telegram links when the target might change later:
  `https://your-site/c/CODE` → static redirect → `https://t.me/<bot>/<app>?startapp=CODE`. Printed codes then
  survive a move to another platform.

## 3. BotFather setup (give these steps to the user)

1. `/newbot` → display name → username ending in `bot`. BotFather replies with the token: it goes straight into
   the host's secret store, never into chat, code or the repo.
2. Make the Mini App:
   - **Main Mini App** (recommended): `/mybots` → bot → Bot Settings → Configure Mini App → enable, set the URL.
     The profile gets a "Launch app" button, the app becomes eligible for the Apps tab, and it opens with
     `https://t.me/<bot>?startapp=<param>`.
   - **Named direct-link app:** `/newapp` → pick the bot → title, description, image, URL, short name. It opens with
     `https://t.me/<bot>/<short_name>?startapp=<param>`.
   - **Menu button:** `/setmenubutton`, or per user with `setChatMenuButton`.
3. Splash screen: `/mybots` → bot → Bot Settings → Configure Mini App → Configure Splash Screen (icon plus light
   and dark colours; there's a preview).
4. Leave the 10.2 origin protection on.
5. Optional: profile screenshots and video previews (needed to be featured in the Apps tab), description, about
   text, a privacy policy link.

BotFather menus move around and the BotFather Mini App offers the same settings in a newer UI. If a menu name
differs, describe the goal and let the user find it there.

## 4. Launch methods and what each gives you

| Launch from | initData / user info | Can do | Notes |
|---|---|---|---|
| Keyboard button (`KeyboardButton.web_app`) | Empty | `sendData` (≤ 4096 bytes, closes the app, bot gets `web_app_data`) | The only way `sendData` works |
| Inline button (`InlineKeyboardButton.web_app`) | User + `query_id` | `answerWebAppQuery` posts a message for the user | |
| Menu button | Same as inline button | Same | 6.0+ |
| Inline mode (`InlineQueryResultsButton`) | Empty | `switchInlineQuery` back | No chat access |
| Direct link `t.me/<bot>/<app>` | User, `start_param`, `chat_type`, `chat_instance` | Shared multi-user state per chat | No chat access. Full height since 7.6; `&mode=compact` for half height |
| Main Mini App `t.me/<bot>?startapp` | Same as direct link | Same | `mode=compact` or `mode=fullscreen` |
| Attachment menu | User, chat/receiver, `query_id` | `answerWebAppQuery` | Production only for major Telegram Ads advertisers; any bot in the test environment |
| Chat join request (`sendChatJoinRequestWebApp`) | User, chat, `chat_join_request_query_id` | `answerChatJoinRequestQuery` | 10.1+ |

**Start parameter:** `startapp=<value>` arrives as `initData.start_param` and as `tgWebAppStartParam`. Keep it
short and URL-safe (A–Z a–z 0–9 `_` `-`; the bot `start` parameter is capped at 64 base64url characters). Use a
fixed delimiter for several values (`c_CDN-B`), and act on it only after server validation.

## 5. Client bootstrap

```html
<head>
  <!-- before any other script; copy the current URL (it may carry a ?NN version) from the docs -->
  <script src="https://telegram.org/js/telegram-web-app.js"></script>
</head>
```

```js
const tg = window.Telegram?.WebApp;
const inTelegram = Boolean(tg && tg.initData);           // empty outside Telegram or from keyboard/inline launches

// 1. Save launch data before any router touches location.hash (hash routers lose it on reload).
const launch = { initData: tg?.initData || '', startParam: tg?.initDataUnsafe?.start_param || '' };

// 2. Show the app fast.
tg?.ready();                                              // hide Telegram's placeholder as soon as first paint is ready
tg?.expand();
if (tg?.isVersionAtLeast('6.1')) { tg.setHeaderColor('bg_color'); tg.setBackgroundColor('bg_color'); }
if (tg?.isVersionAtLeast('7.10')) tg.setBottomBarColor('bottom_bar_bg_color');

// 3. Outside Telegram: show "Open in Telegram" (or a dev mock) instead of a broken app.
if (!inTelegram) renderOpenInTelegram('https://t.me/<bot>?startapp=' + encodeURIComponent(launch.startParam));
```

**SDK choice.** For small apps, the official script plus a thin wrapper of your own is enough and has no
dependency risk. For larger React/TypeScript apps, `@tma.js/sdk` (with its React bindings) gives typed
components, mounting and CSS-variable binding. The package names have changed over time
(`@telegram-apps/*` → `@tma.js/*`), so check npm and https://docs.telegram-mini-apps.com before installing, pin
exact versions, and use one SDK per app.

## 6. Sign-in: validate initData on the server

Send the raw `initData` string with every API call, conventionally as `Authorization: tma <initData>`. On the
server:

1. Parse it as a query string. Take every field **except `hash`**, sort them by key, and join them as `key=value`
   with `\n`. That's the data-check-string.
2. `secret_key = HMAC_SHA256(key = "WebAppData", message = bot_token)`.
3. `expected = hex(HMAC_SHA256(key = secret_key, message = data_check_string))`. It must equal `hash` (compare in
   constant time).
4. Reject it if `auth_date` is older than your window (1 hour for sensitive writes; up to 24 hours for a casual app).
5. Use `user.id` as the stable key. It can need up to 52 bits, so store it as a string or bigint, not a 32-bit int.

**Node / edge runtimes:**
```js
import crypto from 'node:crypto';
export function validateInitData(raw, botToken, maxAgeSec = 3600) {
  const params = new URLSearchParams(raw);
  const hash = params.get('hash'); if (!hash) throw new Error('no hash');
  params.delete('hash');
  const dcs = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
  if (hash.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(hash, 'hex'))) throw new Error('bad hash');
  const age = Date.now() / 1000 - Number(params.get('auth_date'));
  if (!(age >= 0 && age <= maxAgeSec)) throw new Error('expired');
  return { user: JSON.parse(params.get('user') || 'null'), startParam: params.get('start_param') || '' };
}
```
Or use a maintained library: `@tma.js/init-data` → `validate(raw, botToken, { expiresIn: 3600 })` or
`safeValidate(...)`.

**Google Apps Script** (no `URLSearchParams`; the token lives in Script Properties):
```js
function validateInitData_(raw, maxAgeSec) {
  const token = PropertiesService.getScriptProperties().getProperty('BOT_TOKEN');
  const dec = x => decodeURIComponent(x.replace(/\+/g, ' '));
  const pairs = raw.split('&').map(p => { const i = p.indexOf('='); return [dec(p.slice(0, i)), dec(p.slice(i + 1))]; });
  const hash = (pairs.find(([k]) => k === 'hash') || [])[1];
  const dcs = pairs.filter(([k]) => k !== 'hash').sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => k + '=' + v).join('\n');
  const bytes = s => Utilities.newBlob(s).getBytes();
  const secret = Utilities.computeHmacSha256Signature(bytes(token), bytes('WebAppData'));
  const hex = Utilities.computeHmacSha256Signature(bytes(dcs), secret).map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
  if (!hash || hex !== hash) throw new Error('bad hash');
  const authDate = Number((pairs.find(([k]) => k === 'auth_date') || [])[1]);
  if (Date.now() / 1000 - authDate > maxAgeSec) throw new Error('expired');
  return JSON.parse((pairs.find(([k]) => k === 'user') || [])[1] || 'null');
}
```

**Third-party check without the token:** verify the Ed25519 `signature` field. The data-check-string is
`<bot_id>:WebAppData\n` followed by the sorted fields, excluding `hash` and `signature`. Use Telegram's public key:
production `e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d`, test
`40055058a4ee38156a06562e52eece92a771bcd8346a8c4615cb7376eddf72ec`. Pad base64url signatures before decoding.

After validation, authorise on the server: roles such as crew or admin live in your DB, never in the client.

## 7. Native UI and UX

**Telegram's design guidelines:**
1. Mobile-first and responsive.
2. Controls that look and behave like Telegram's own.
3. Smooth animation, ideally 60 fps.
4. An accessibility label on every input and image.
5. Use the theme colours.
6. Respect the safe areas, especially in fullscreen.
7. On Android, read the performance class (LOW, AVERAGE or HIGH) from the User-Agent and cut effects on low-end
   devices.

**Theme:** use the `--tg-theme-*` CSS variables for surfaces and text (`bg_color`, `text_color`, `hint_color`,
`link_color`, `button_color`, `button_text_color`, `secondary_bg_color`, `section_bg_color`,
`destructive_text_color` and others) and `--tg-color-scheme`. Keep brand colours for accents. Listen for
`themeChanged`.

**Viewport and safe areas:**
- Never size with `100vh`.
- Use `var(--tg-viewport-stable-height)` for anything pinned to the bottom. `--tg-viewport-height` moves during
  gestures and the keyboard.
- Pad with `--tg-safe-area-inset-*` (system UI) and `--tg-content-safe-area-inset-*` (Telegram UI), both 8.0+.
  These matter in fullscreen (`requestFullscreen()`, 8.0+; listen for `fullscreenChanged` and `fullscreenFailed`).

**Bottom buttons:**
- Use `MainButton` (plus `SecondaryButton`, 7.10+) for the screen's primary action rather than an in-page button:
  `setParams({ text, color, text_color, is_active, is_visible, has_shine_effect, position })`.
- Call `showProgress()` while saving and `disable()` to stop double submits.
- Remove handlers with `offClick` when the screen changes.

**Back button:** bind `BackButton` (6.1+) to your router's history. Show it on every screen except the first.

**Gestures:**
- `enableClosingConfirmation()` (6.2+) while there's unsaved input.
- `disableVerticalSwipes()` (7.7+) only on screens whose own drags would otherwise close the app (canvas, maps,
  sliders). It replaces the old scroll-collapse hacks.

**Feedback:**
- `HapticFeedback.impactOccurred('light'|'medium'|'heavy'|'rigid'|'soft')` on presses.
- `notificationOccurred('success'|'error'|'warning')` on results.
- `selectionChanged()` only when a selection changes.

**Dialogs:** use `showPopup` (title ≤ 64 characters, message ≤ 256, 1–3 buttons), `showAlert` and `showConfirm`
(6.2+) instead of `alert()` and `confirm()`.

**QR scanning:**
- `showScanQrPopup({ text })` (6.4+). The `qrTextReceived` event gives `data`; return `true` from the callback to
  close the scanner. `scanQrPopupClosed` (7.7+) fires when the user closes it.
- Accept both your own URL form and the bare code.
- Fall back to a file input with `capture` where the native scanner is unsupported.

**Links:**
- `openLink(url, { try_instant_view })` for outside sites; it must run inside a user gesture.
- `openTelegramLink('https://t.me/...')` for Telegram links. Since 7.0 it no longer closes the app.

**Other native features:**
- `addToHomeScreen()` / `checkHomeScreenStatus()` (8.0+).
- `shareMessage(id)` with a prepared message from `savePreparedInlineMessage` (8.0+).
- `shareToStory` (7.8+).
- `downloadFile` (8.0+; send `Content-Disposition` and `Access-Control-Allow-Origin: https://web.telegram.org`).
- `requestContact` (6.9+).
- `LocationManager` (8.0+).
- `BiometricManager` (7.2+).
- `hideKeyboard()` (9.1+).
- `requestChat` (9.6+, needs `savePreparedKeyboardButton`).

**Loading and performance:**
- Call `ready()` as soon as the first screen can paint, and show a skeleton.
- Split bundles; keep Telegram-dependent code client-side (no SSR calls to `window.Telegram`).
- Animate only `transform` and `opacity`.

**Photos and files:** `<input type="file" accept="image/*" capture="environment">` works in the webview on most
phones, but test it on iOS and Android early. Shrink images on the device (canvas) before upload.

## 8. Messaging users from the bot

- A bot can only message a user who has started it or granted write access. In a Mini App:
  - check `initDataUnsafe.user.allows_write_to_pm`;
  - if it's false, call `requestWriteAccess(cb)` (6.9+) at a moment that explains why ("Get a reminder when it's
    due?"); `writeAccessRequested` gives `allowed` or `cancelled`;
  - store the result server-side.
- Send with `sendMessage` using `chat_id = user.id` (the private chat id equals the user id). Add an inline button
  with `web_app` or a `url` to `https://t.me/<bot>?startapp=<param>`, so the message opens the right screen.
- Bot FAQ limits: no more than about 1 message per second in one chat, 20 per minute in a group, and about 30
  per second overall (paid broadcasts go higher). Queue reminder runs and retry 429s after `retry_after`.
- Scheduled messages need a scheduler: host cron, an Apps Script time-driven trigger, or a queue. Telegram
  Serverless lists none as of Oct 2026.
- For a webhook bot, set `secret_token` in `setWebhook` and check the `X-Telegram-Bot-Api-Secret-Token` header on
  every update.

## 9. Storage

| Store | Limits | Use for |
|---|---|---|
| Your server DB | Yours | The source of truth: anything that matters, anything shared |
| `CloudStorage` (6.9+) | 1024 items per user per bot; keys 1–128 chars `[A-Za-z0-9_-]`; values ≤ 4096 chars | Small per-user preferences synced across devices |
| `DeviceStorage` (9.0+) | 5 MB per user per bot, on this device | Drafts, caches |
| `SecureStorage` (9.0+) | 10 items per user per bot; Keychain or Keystore | Device tokens or keys |
| `localStorage` | Can be wiped or missing on some clients | Nothing important |

## 10. Payments (brief, re-check the rules)

- Digital goods and services are sold in **Telegram Stars** (currency `XTR`). Create an invoice link on the server
  (`createInvoiceLink`), open it with `openInvoice(url, cb)` (6.1+). `invoiceClosed` returns `paid`, `cancelled`,
  `failed` or `pending`.
- Grant the item only from the server after the payment update arrives.
- Physical goods use a payments provider. Read Telegram's current payment terms before building.

## 11. Growth and discovery

- Main Mini App plus profile media previews, and accepting Stars, improve the chance of being featured in the
  Apps tab.
- Share with `shareMessage`, `switchInlineQuery(query, chat_types)` and story sharing. Deep links carry
  `startapp` referral codes, validated on the server before any reward.

## 12. Testing and debugging

**Inspect on device:**
- **iOS:** tap Settings ten times → enable "Allow Web View Inspection", then Mac Safari → Develop → the device.
- **Android:** enable USB debugging; in Telegram, press and hold the version number at the bottom of Settings
  twice → Debug Settings → "Enable WebView Debug"; then open `chrome://inspect/#devices`.
- **Telegram Desktop Beta (Windows/Linux):** Settings → Advanced → Experimental → enable webview inspection,
  then right-click → Inspect.
- **macOS Beta:** click Settings five times → "Debug Mini Apps", then right-click → Inspect Element.
- Eruda is handy as an on-device console during development; remove it for release.

**Test environment:**
- A separate Telegram account and a separate bot from the test server's @BotFather.
- Bot API calls go to `https://api.telegram.org/bot<token>/test/METHOD`.
- Plain HTTP Mini App URLs are allowed there.
- How to log in: iOS: Settings ×10 → Accounts → Login to another account → Test. Desktop: Shift+Alt and
  right-click Add Account → Test Server.

**Local development:** serve over an HTTPS tunnel (cloudflared or ngrok) and point a test bot's Mini App URL at it.

**Test matrix:**
- Clients: iOS, Android (include a low-end phone), Desktop, macOS, Web (web.telegram.org, inside an iframe).
- Light and dark theme.

**Flows to run every release:**
1. First launch from each entry point (QR, link, menu, message button), including a non-empty `startapp`.
2. Relaunch and reload, so a hash router doesn't lose launch data.
3. Theme switch while open.
4. Keyboard open on every form, so nothing hides behind it.
5. Rotate, fullscreen in and out, safe areas.
6. Minimise and restore (`activated` / `deactivated`).
7. Slow and offline network: MainButton progress, retries, no double submit.
8. Expired `initData`: the app fails clearly and offers a relaunch.
9. A user with no username and no last name.
10. Every outbound link (origin hardening).
11. Camera and file upload on iOS and Android.

## 13. Security and privacy checklist

- [ ] `initData` validated on every API call, with an `auth_date` window. `initDataUnsafe` is never trusted.
- [ ] The bot token is only in the host's secret store. It's not in the repo, client bundle, logs or URLs.
- [ ] Server-side authorisation for roles. `start_param` carries no secrets.
- [ ] The webhook checks `X-Telegram-Bot-Api-Secret-Token`.
- [ ] Origin hardening stays on. No navigation off-origin.
- [ ] Rate limits on write endpoints. Idempotency keys on create actions (taps get retried).
- [ ] Minimal personal data: Telegram id, name and username only as needed. A short privacy notice in the app.
  Retention rules, e.g. delete photos after 30 days.
- [ ] Follow the Telegram Bot Developer Terms of Service.

## 14. Go-live checklist

- [ ] Production bot made; token in secrets; Main Mini App or `/newapp` URL points at production.
- [ ] Splash screen, profile description, about text, privacy link, and media previews if wanted.
- [ ] Menu button set. `startapp` links and QR codes tested from a phone camera.
- [ ] Write access asked at a meaningful moment. The first reminder was delivered in a real test.
- [ ] Error reporting and logs on the API. A backup of the data store.
- [ ] Section 12 matrix passed on a real iPhone and a real Android phone.
- [ ] A support path for people without Telegram, if any.

## Quick reference: minimum Bot API versions

6.1 BackButton, HapticFeedback, setHeaderColor/setBackgroundColor, openInvoice · 6.2 showPopup/Alert/Confirm,
closing confirmation · 6.4 showScanQrPopup, openLink try_instant_view · 6.7 switchInlineQuery · 6.9
CloudStorage, requestWriteAccess, requestContact · 7.0 SettingsButton, more theme keys, openTelegramLink keeps the
app open · 7.2 BiometricManager · 7.6 direct links open full height · 7.7 disable/enableVerticalSwipes,
scanQrPopupClosed · 7.8 shareToStory · 7.10 SecondaryButton, setBottomBarColor, shine effect · 8.0 fullscreen,
safe areas, home screen, orientation lock, shareMessage, downloadFile, emoji status, location, motion sensors,
splash screen · 9.0 DeviceStorage, SecureStorage · 9.1 hideKeyboard · 9.5 BottomButton.iconCustomEmojiId · 9.6
requestChat · 10.1 chat join request Mini Apps · 10.2 origin hardening.
