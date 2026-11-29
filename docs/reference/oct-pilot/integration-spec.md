# Integration spec: the Google Sheet data contract and how the app uses it

Owner: Google Sheets integration lead (INT) · Phase: 3 (build) · **v0.6** (CR-09) ·
Sun 25 Oct 2026 · Status: draft, updated from the build (changelog in section 14; details in `build-notes.md`). Includes the product owner's CR-05 / CR-06 decisions (photos on
every return, cover pictures; section 15) and the developer's G2 review (`docs/04-technical/review-G2-design.md`).

**Authoritative inputs:**
- `docs/00-delivery/lead-rulings-G1.md`: T-01 to T-13, R-01 to R-10, D-02 and D-05, and the **product owner
  decisions PO-01 to PO-06** (25 Oct, 10:27).
- `docs/04-technical/architecture.md` §8 and §9: the interface and settings, co-signed in `adapter-interface.md`
  v1.0.
- `context/build-spec.md`: the settled schema and decisions.
- `docs/01-requirements/user-stories.md` **v1.1**: the Gate 1 rework, reconciled in section 14. The BA's CR-05 /
  CR-06 story update is still to come; section 15 follows the PO decisions and UX's `screens.md` / `microcopy.md`
  as of 25 Oct 10:32.

Also used: my G1 review (`review-G1-stories.md`) and the DEV, QA and UX G1 and G2 documents.

**Companion documents (same folder):**
- `adapter-interface.md` **v1.1, frozen at G3**: the TypeScript interfaces (`SheetsAdapter`, `PhotoStore`) and the
  behaviour contract, with DEV's amendments A1–A3.
- `tools/make_sheet_template.py`: rebuilds the template.
- `setup-runbook.md`: maintainer steps.
- `sheet-template.xlsx`: the Sheet to import.

**Plain words used here:**
- **Tab:** one sheet inside the Google Sheet.
- **Batch:** several changes sent in one call.
- **Request key (`request_id`):** a random code that travels with one Confirm or one Return, so a repeat is
  recognised.
- **Read-back:** reading the rows again straight after writing them.
- **Voided row:** a losing attempt, marked and never counted, and never deleted.
- **Quota:** Google's per-minute limit on calls.

### G2 exit checklist (the integration lead's part)
- ☑ The data contract covers every field the stories use, with type, format, allowed values, owner, validation and
  protection (section 3)
- ☑ The in / out / needs_check / retired transitions are written down (section 3.7)
- ☑ Calls per user action, caching, batching and backoff on Google's 429 answer (sections 5, 7, 8)
- ☑ The peak-load call budget fits the quota with margin (section 10): about 40 reads and 18 writes in the worst
  minute, against 60 + 60, and 20 saves a minute stay inside 48 (US-NFR-05 AC5)
- ☑ Every write has a defined slow, failed and "saved but the answer was lost" outcome (sections 6, 8)
- ☑ Setup runbook drafted (`setup-runbook.md`); template workbook built (`sheet-template.xlsx`)
- ☑ CR-05 / CR-06: return photos in a Google Drive shared drive, and cover pictures. Columns, calls, idempotency,
  viewing, quotas, mock and tests are in section 15
- ☐ BA confirms the contract matches story meaning; DEV confirms it fits the app; PO signs G2

---

## 0. Key decisions at a glance

| # | Decision | Why | Section |
|---|---|---|---|
| K-01 | **Timestamps are text in one fixed form:** `2026-11-08T21:15:03+08:00` | Unambiguous, independent of the Sheet's time zone and locale, sorts correctly as text, and can't be turned into a date serial (R-03) | 3.1 |
| K-02 | **Columns are found by header name**, never by position. Tabs are found by exact name | The IC can add columns to Games and the app keeps working (US-IC-03 AC5) | 2.3 |
| K-03 | **Schema version** is stored in the spreadsheet's developer metadata (`bgqr_schema_version`), a hidden label written through the API (T-02). The app checks it at start-up, and stops saving on a mismatch | Safe upgrades; never write into a layout the app doesn't understand | 2.2, 12 |
| K-04 | **Each user action = one fresh batch read + one all-or-nothing `spreadsheets.batchUpdate` + one read-back** (T-01) | Google applies one batchUpdate entirely or not at all; the read-back settles races | 6 |
| K-05 | **The row added first wins.** The losing request voids its own rows (`voided_at`). An **open loan** = `returned_at` blank **and** `voided_at` blank | Sheets has no locks; this needs no new service (D-05) | 6.2 |
| K-06 | **Repeats are recognised by `request_id`.** It is made for the phone's bag (or for one Return), kept through retries, and stored on every row | "Check again" never duplicates (US-BOR-11, US-NFR-03 AC3) | 6.7 |
| K-07 | **Out comes from Loans** (an open loan). `Games.status` mirrors it. The app writes `in` / `needs_check` (and the `out` mirror) and never overwrites `retired` (T-04) | Two writers share that cell | 3.7 |
| K-08 | **Free text** (name, CG) is written only as plain string values, never as formulas. A leading `= + - @`, tab or line break is made harmless with a leading apostrophe, which the app removes when reading | Safe in Sheets and in CSV/Excel exports (US-ONB-03 AC7) | 4 |
| K-09 | **Caching:** the member-facing catalogue is held for up to 30 s, with no personal data. Crew and IC lists always read fresh (T-06). Personal data is held only in one server instance's memory, for up to 30 s | Freshness where it matters, quota where it doesn't | 7 |
| K-10 | **Health tab:** one row of counts per server instance, at most once every 5 minutes (T-03, CR-02) | Lasting evidence for US-NFR-04 AC1; logs last only an hour | 9 |
| K-11 | **loan_id:** `L-` + a running number (≥4 digits) + 2 random digits, for example `L-023147`. No renumbering. A duplicate (about 1 in 100 of the already rare same-second checkouts) is detected and listed, never merged. Paper rows use `L-P…` (T-08 "random suffix-safe", BR-18, US-BOR-09 AC6 and AC9). Co-signed by DEV (G3) | Short, readable IDs, and one write per Borrow | 6.10 |
| K-12 | **Business time** is taken by calling the request's clock **once**, after the fresh read and checks, right before the write. The due choice (Tonight, Sunday, a date) is stamped then (DEV-G2-01) | A Confirm that crosses midnight is stamped correctly | 6.1, 6.2 |
| K-13 | **Return photos go first** (CR-05). The phone shrinks the photo to about 400 KB (Q-38), and the server saves it to a folder in a Google Drive **shared drive**, keyed by the Return's `request_id`. Only then is the return saved to the Sheet, with `photo_url` and `photo_file_id` in the same single write | One photo file per attempt; a failed Sheet write leaves an orphan the IC can find | 15 |
| K-14 | **Photos are never public.** Crew and the IC see them through the app, signed in. The `photo_url` link opens only for members of the shared drive | Youth safeguarding (PO-03) | 15.6 |
| K-15 | **Cover pictures** (CR-06): optional `Games.cover_url`, either a file in the shared drive (preferred) or an `https` image. Always served through the app, cached; a placeholder when blank | Privacy (no third-party requests from phones) and speed | 15.7 |

---

## 1. Scope

This spec covers the four settled tabs (Games, Members, Loans, Returns), the columns added at G1 (T-02), the Health
tab (T-03), and every Sheets call the app makes. Screen behaviour belongs to UX and the BA, and code structure to
DEV. Anything here that would change a settled decision is marked **CR** and is not assumed.

---

## 2. Configuration

### 2.1 Settings used by the Sheets and Drive layers (Vercel environment variables)

| Variable | Example (fake) | Required | Meaning |
|---|---|---|---|
| `ADAPTER` | `google` | yes | `mock` (default for development and tests) or `google`. T-09: the app refuses to start with `google` and `TEST_HOOKS=1` |
| `SHEET_ID` | `1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd` | with `google` | The long ID in the Sheet's address, between `/d/` and `/edit` |
| `GOOGLE_SA_EMAIL` | `bgqr-app@bgqr-helpdesk.iam.gserviceaccount.com` | with `google` | The service account's email (`client_email` in the key file) |
| `GOOGLE_SA_KEY` | a PEM private-key block (`-----BEGIN …` to `…END … KEY-----`, with `\n` line breaks) | with `google` | The private key (`private_key` in the key file). Literal `\n` is turned into line breaks, so either paste style works. Never logged. **Two tokens** come from it: Sheets scope only for the Sheet, Drive scope only for photos (section 15.3) |
| `DRIVE_FOLDER_ID` | `0AbCdEfGhIjKlMnOpQrStUvWxYz012345` | with `google` | The ID of the **Return photos** folder inside the BGQR shared drive (from its address, after `/folders/`). Month folders are created inside it. Missing or unreachable → returns are paused (section 15.8) |
| `PHOTO_MAX_BYTES` | `1000000` | no | The server's limit for one photo from a phone that runs scripts (the phone aims for about 400 KB, Q-38). The no-script form path accepts up to 4 MB (Vercel's 4.5 MB body limit) |
| `PHOTO_RETENTION_DAYS` | (blank) | no | **Parked** (PO-03: privacy sign-off). Blank = no automatic clean-up. Proposed 90 (section 15.9) |
| `READ_ONLY` | `false` | no | `true` pauses every save before any Google call. Borrower screens say "The app is paused. Please use the paper sheet." Used during repairs (section 11) |
| `CATALOGUE_CACHE_SECONDS` | `30` | no | Longest age of member-facing catalogue data (T-06). Never set above 30 |
| `SHEETS_MAX_READS_PER_MIN` / `SHEETS_MAX_WRITES_PER_MIN` | `48` / `48` | no | The app's own soft limits, per server instance (section 10.4) |
| `SHEETS_CALL_TIMEOUT_MS` | `6000` | no | Time limit for one Google call |
| `SAVE_BUDGET_MS` | `12000` | no | Server time limit for one save, retries included (the phone stops waiting at 15 s) |
| `SHEETS_READBACK_IN_RESPONSE` | `false` | no | `true` asks Google to return the read-back inside the write's answer (saves 1 read per save). Stays `false` until the G6 dry run proves it (section 10) |
| `HEALTH_INTERVAL_MINUTES` | `5` | no | Least time between Health rows from one server instance (T-03) |

Settings owned by DEV but used here: `PUBLIC_BASE_URL` (T-11), `TC_APPROVED`, `TC_EFFECTIVE_AT`, `CREW_PIN`,
`IC_PIN`, `COOKIE_SECRET`, `SCANNER_ENABLED`, `PHOTO_FALLBACK` (L-07, default `true`, PO to confirm), `TEST_HOOKS`
and `TEST_HOOK_TOKEN`. These are the final names in
`architecture.md` §9 (DEV-G2-09). The full list with example values is in `setup-runbook.md` step 9.

### 2.2 Start-up: finding the Sheet, tabs and schema version

The first time a server instance needs the Sheet, and again every 10 minutes, the adapter makes one
`spreadsheets.get` call (1 read). It asks only for `properties(timeZone,locale)`, the tab names and IDs
(`sheets.properties(sheetId,title,gridProperties)`) and `developerMetadata`.

- **Tabs** are found by exact name, ignoring case and spaces at either end: `Games`, `Members`, `Loans`, `Returns`
  and `Health`. Extra tabs (the README, or the IC's own tabs) are ignored. The internal tab number (`sheetId`) is
  remembered, because every write uses it.
- **Headers** (row 1 of each tab) come back with every read, so the column map is rebuilt on every read
  (section 2.3).
- **Schema version.** Each app release lists the schema versions it **supports** (this release: **1**) and the
  version it **stamps** (1). US-NFR-09 AC11: if the label doesn't match a supported version, the app makes no
  saves. The rules:

| What the app finds | Reads | Writes | What people see |
|---|---|---|---|
| A supported version, and all required headers present | ✔ | ✔ | Nothing |
| No version label (a fresh Sheet) | ✔ | ✖ (only **Mark as v1** works) | Borrower and crew screens: "The app is paused. Please use the paper sheet." IC banner: "This Sheet isn't marked as schema v1 yet. Open Setup check and tap Mark as v1." |
| A version the app doesn't support: older (the app was upgraded first) or newer (the Sheet was upgraded first, or the app rolled back) | ✔ | ✖ | Same paused message. IC banner: "Sheet is schema vN, this app supports v1. Deploy the matching app version, or finish the schema change (section 12)." |
| A core tab (Games, Members, Loans, Returns) missing, or a required header missing or repeated | ✔ for the tabs that are fine | ✖ for any action that touches that tab | Paused message for those actions. IC banner names the tab and header |
| Health tab missing | ✔ | Saves ✔; Health rows ✖ | IC banner: "Health tab missing: no pilot numbers are being recorded." |
| The Sheet's time zone isn't Asia/Singapore | ✔ | ✔ | IC banner (warning only, because the app doesn't rely on it) |
| **Photo folder** (`DRIVE_FOLDER_ID`) missing, not in a shared drive, or not writable by the service account. Checked by one Drive `files.get` at start-up and every 10 min (section 15.3) | ✔ | Borrow ✔ · **Return ✖** (every return needs a photo, PO-02) · crew actions ✔ | Return screen: "Returns are paused. Please use the paper sheet." IC banner: "Photo folder problem: {reason}. See setup runbook step 7a." |

**Mark as v1** (IC tools → Setup check, behind the IC PIN) writes the version label in one call
(`createDeveloperMetadata`, location = spreadsheet, visibility = project), and only when every header check
passes. DEV builds the page; INT supplies the checks (adapter method `stampSchemaVersion`).
- **Mark as vN over an older label** (section 12 step 4): the old label is deleted in the **same** atomic
  batchUpdate (`deleteDeveloperMetadata` by key, spreadsheet level), so there is never a moment with two labels.
- The app never labels a Sheet **down** (a v2 Sheet stays v2: deploy the matching app instead).
- **Two different labels** (a half-done change by hand) count as no label: no saves until Mark as vN replaces them.

### 2.3 Header mapping rules

1. **The header is row 1** of each tab. Each header is compared after trimming spaces at both ends, lower-casing,
   and turning inner spaces and hyphens into `_`. So `Ref weight g` matches `ref_weight_g`.
2. **Every required column must appear exactly once.** A column that is missing or appears twice makes that tab
   unwritable (section 2.2).
3. **Unknown columns are ignored.** The app never reads or writes them. In Games the IC may add their own columns
   anywhere, though to the right is clearer. In Members, Loans, Returns and Health, **no IC columns and no
   formulas** (section 3.8 explains why).
4. **Column order doesn't matter to the app.** Positions come from the header row of the same read that the write
   is based on.
5. **The app never writes row 1**, never inserts, moves or deletes rows or columns, and never changes formatting.

---

## 3. Data contract

### 3.1 Conventions for every tab

| Kind | How it's stored | Written with | Read rule |
|---|---|---|---|
| Text | String | `userEnteredValue.stringValue` | Trim spaces at both ends. Remove one leading `'` added by section 4 |
| Whole number | Number | `userEnteredValue.numberValue` | A number, or text of digits (hand-typed `1,250` and `1250g` are parsed). Anything else = invalid |
| Fixed value ("enum") | Lower-case text from a fixed list | `stringValue` | Trim and lower-case before comparing; anything else = invalid (never guessed) |
| **Timestamp** | Text, exactly `YYYY-MM-DDTHH:mm:ss+08:00` (25 characters) | `stringValue` | Also accepted on read (hand-typed rows): `YYYY-MM-DD HH:mm:ss +08:00`, `YYYY-MM-DD HH:mm:ss` (taken as SG time), and a Sheets date number (taken as SG time). These are reported as a "hand-typed format" warning. The app always writes the canonical form |
| Blank | An empty cell | not written, or `stringValue: ""` when clearing | Empty and all-spaces both count as blank |
| Phone | 8 digits as text | `stringValue` | A hand-edited cell may come back as a number: turned back into 8-digit text. Blank = erased (T-13) |

**Why text timestamps rather than Sheets dates (K-01):**

| | ISO text with +08:00 (chosen) | Sheets date number |
|---|---|---|
| Same moment everywhere | Yes, the offset is in the value | Depends on the spreadsheet's time-zone setting |
| What the API returns | The same string every time | A number, or a locale-dependent string, depending on read options (RAID R-03) |
| Mock fidelity | Trivial | Must copy Google's serial rules and locale formats |
| Sorting | Text order = time order. Singapore has had no daylight saving since 1982, and every value has the same length and offset | Correct |
| Reading by people | `2026-11-08T21:15:03+08:00`: clear, slightly technical | Friendlier |
| The IC filtering by date | "Text starts with 2026-11", or a helper formula in the IC's own tab (section 3.8) | "Date is after" works |
| Risk from hand edits | None if the column is formatted Plain text (the template does this) | Typing a date in another format silently makes a different date |

The only cost is friendlier filtering for the IC, and the IC's own tab can add that with a formula. US-NFR-09 AC5
is met: one consistent, readable format that includes the offset.

### 3.2 Games: one row per physical copy. Owner: **IC by hand**; the app writes `status` only

| Col | Header | Type and format | Allowed values / rule | Required | Written by | Sheet validation | Stories |
|---|---|---|---|---|---|---|---|
| A | `qr_id` | Text `BG-nnn-L` | `^BG-[0-9]{3}-[A-Z]$`; unique after the BR-01 matching | Yes | IC | Custom rule, reject: `=AND(REGEXMATCH(A2,"^BG-[0-9]{3}-[A-Z]$"),COUNTIF($A$2:$A,A2)=1)` (runbook adds it) | all; BR-01; IC-06 |
| B | `title` | Text | Not blank | Yes | IC | none | BOR-01, CRW-02, IC-08 |
| C | `copy` | Text, 1 letter | A–Z; should match the code's letter (if not, the code wins and a warning shows) | Yes | IC | Dropdown A–F, warning | BOR-01 |
| D | `zone` | Text | Shown exactly as typed (Q-26) | Yes | IC | none for now; a dropdown after the zone names are agreed (UX-31) | BOR-01, RET-08, CRW-03 |
| E | `check_method` | Enum | `weight` · `layout_card` | Yes when pilot = yes | IC | Dropdown, reject | RET-03, RET-05 |
| F | `ref_weight_g` | Whole number | 10–9999 | When `weight` | IC | Whole number 10–9999, reject | RET-03, RET-04 |
| G | `tolerance_g` | Whole number | ≥ 1 and < ref_weight_g | When `weight` | IC | Whole number 1–9999, reject (the "less than ref" rule is in the catalogue check) | RET-03 |
| H | `video_url` | Text | Blank, or a link starting `https://` | No | IC | "Text is a valid URL", warning (runbook) | BOR-04 |
| I | `status` | Enum | `in` · `out` · `needs_check` · `retired` | Yes | **App** (`in`, `needs_check`, and the `out` mirror) **and IC** (types `retired` or `in` only) | Dropdown, reject; **warn before editing** protection | everywhere; T-04 |
| J | `pilot` | Enum | `yes` · `no` (only `yes` is live) | Yes | IC | Dropdown, reject | BR-02, IC-03 AC6 |
| K | `cover_url` | Text or blank (CR-06, PO-04) | Blank (placeholder), a Drive link to a file in the BGQR shared drive (`https://drive.google.com/file/d/<id>/…` or `…open?id=<id>`), or another `https://` image address. Section 15.7 | No | IC | "Text is a valid URL", warning (runbook) | BOR-01 AC1, S1/S4/S6 |
| L+ | (IC's own) | — | Ignored by the app | — | IC | — | IC-03 AC5 |

**Sent to phones:** never `ref_weight_g` or `tolerance_g` before the reading is saved (DEV-G1-26). That is the
app's rule; the adapter returns them only to server code.

### 3.3 Members: one row per borrower. Owner: **the app**; the IC fixes rows only by written procedure

| Col | Header | Type and format | Allowed values / rule | Required | Written by / when | Sheet settings | Stories |
|---|---|---|---|---|---|---|---|
| A | `phone` | Text, 8 digits | `^[89][0-9]{7}$`; **the key** (unique) | Yes | App, new member at Confirm | Plain text; custom rule (warning) `=REGEXMATCH(TO_TEXT(A2),"^[89][0-9]{7}$")` | ONB-01 to 05 |
| B | `name` | Text | 1–40 characters after trim; stored per section 4 | Yes | App at Confirm; ONB-07 | Plain text | ONB-03, BOR-08, CRW-02 |
| C | `cg` | Text | 1–40 characters, or `None` | Yes | App at Confirm; ONB-07 | Plain text | ONB-03, CRW-02 |
| D | `tc_accepted_at` | Timestamp | Time of the Confirm on which the T&C box was ticked | Yes | App (first borrow, re-consent ONB-06, known number on a new phone ONB-05 AC3) | Plain text | ONB-02, ONB-06 |
| E | `last_borrow_at` | Timestamp | Time of the latest Confirm | Yes | App at every Confirm | Plain text | BOR-09 AC3, retention (Q-07) |

Duplicate phones (two first-time Confirms with one number, very rare): the app uses and updates the **first** row,
and the catalogue check lists the duplicate. **Erasure (T-13):** the IC deletes the Members row and blanks that
phone on the member's Loans rows (runbook step 15).

### 3.4 Loans: one row per copy borrowed; one `loan_id` per checkout. Owner: **the app** (IC paper rows by procedure)

| Col | Header | Type and format | Allowed values / rule | Required | Written by / when | Sheet settings | Stories |
|---|---|---|---|---|---|---|---|
| A | `loan_id` | Text | App: `L-` + running number (≥4 digits) + 2 random digits, e.g. `L-023147` (section 6.10). Paper: `L-P` + ≥4 digits (T-08). The same on every row of one checkout | Yes | App at Confirm; IC for paper rows | Plain text | BOR-09, BOR-12, RET-09 |
| B | `qr_id` | Text | A canonical code that exists in Games | Yes | App at Confirm | Plain text | all crew lists |
| C | `phone` | Text, 8 digits | As Members.phone; **blank only after erasure** | Yes (until erased) | App at Confirm; IC blanks it at erasure | Plain text | CRW-02, 05, 06; BOR-13 |
| D | `borrowed_at` | Timestamp | The server time when the save is sent (one moment per checkout) | Yes | App | Plain text | CRW-02, IC-08 |
| E | `due_at` | Timestamp | Always `T23:59:59+08:00` (R-03, BR-06) | Yes | App | Plain text | BOR-08, CRW-03, CRW-05 |
| F | `context` | Enum | `weekend` · `weekday` (BR-08, from `borrowed_at`) | Yes | App | Dropdown | BOR-14, IC-08 |
| G | `returned_at` | Timestamp or blank | Equal to the counted Returns row's `returned_at` | No | App at Return | Plain text | RET-09 |
| H | `reminded_at` | Timestamp or blank | Latest reminder only (BR-20) | No | App at Send WhatsApp | Plain text | CRW-05, CRW-06 |
| I | `request_id` | Text | `r-` + 20 characters from `a–z` and `2–7`; blank on paper rows | Yes for app rows | App at Confirm | Plain text | BR-05, BOR-11, NFR-03 AC3 (T-01) |
| J | `voided_at` | Timestamp or blank | Set only on the app's own losing rows (section 6.2), or by the IC when fixing "2 open loans" (runbook step 14) | No | App; IC by procedure | Plain text | BOR-10 AC4, NFR-09 AC3 (T-01) |
| K | `remind_count` | Whole number or blank (= 0) | Goes up by 1 with each reminder | No | App at Send WhatsApp | none | IC-08 AC3 (T-02) |

### 3.5 Returns: one row per return. Owner: **the app**

| Col | Header | Type and format | Allowed values / rule | Required | Written when | Stories |
|---|---|---|---|---|---|---|
| A | `loan_id` | Text | The open loan's `loan_id` | Yes | Return | RET-09 |
| B | `qr_id` | Text | Canonical code | Yes | Return | CRW-04, CRW-07, IC-09, IC-10 |
| C | `returned_at` | Timestamp | The same value written to Loans.returned_at | Yes | Return | CRW-07, IC-08 |
| D | `weight_g` | Whole number or blank | 10–9999; blank for a layout card or "The scale isn't here" | No | Return | RET-03, RET-04, RET-06 |
| E | `check_result` | Enum | `ok` · `flagged` · `layout_card` (spec values, unchanged) | Yes | Return | RET-03, RET-05 |
| F | `play_again` | Enum | `yes` · `no` · `skipped` | Yes | Return | RET-07, IC-09 |
| G | `drop_point` | Enum | `shelf` · `box` | Yes | Return | RET-08, CRW-07 |
| H | `request_id` | Text | As in Loans; blank on paper rows | Yes for app rows | Return | RET-09 AC5 |
| I | `voided_at` | Timestamp or blank | Set only by the losing request of a duplicate return | No | Return (loser) | RET-09 AC6 |
| J | `checked_at` | Timestamp or blank | When crew tapped "Checked, all there" for this flagged return | No | Checked (CRW-04) | CRW-04 AC5, NFR-11 AC1 |
| K | `flag_reason` | Enum or blank | `out_of_range` · `reported_missing` · `card_not_checked` · `no_scale` · `no_reference` · `bad_method` · `photo_failed` (only the L-07 fallback, A1); blank when the check passed. `no_scale` replaces v1.2's `not_weighed` (PO-02, stories v1.3). The adapter still *reads* a hand-typed `not_weighed` as "Not weighed", but it is not an allowed value | When flagged | Return | CRW-04 AC1, RET-05 AC6, RET-06 (PO-02) |
| L | `status_after` | Enum | `in` · `needs_check` · `retired`: what this return set (or left) as the copy's status | Yes | Return | RET-10 AC4, IC-10 AC3 |
| M | `return_via` | Enum | `scan` (normal) · `reborrow` (the "Want to borrow it?" path, BOR-03) · `paper` | Yes | Return | spec phase 3 measure "unscanned returns" |
| N | `photo_url` | Text | The Drive link of the return photo (`webViewLink`, `https://drive.google.com/file/d/<id>/view?usp=drivesdk`). It opens only for **members of the shared drive** (IC, maintainer), never for anyone with the link | Yes for app rows (PO-02); blank on paper rows | Return | CR-05, PO-03 |
| O | `photo_file_id` | Text | The Drive file ID, `[A-Za-z0-9_-]{20,100}`. What the app uses to show the photo to crew (section 15.6) | Yes for app rows; blank on paper rows | Return | CR-05 |

Sheet settings: Plain text on the text and timestamp columns, and a dropdown on each enum column.

**How a check maps to the columns** (the logic itself is the domain's: BR-14, BR-15, BR-17):

| Situation | `check_result` | `flag_reason` | `weight_g` | `status_after` |
|---|---|---|---|---|
| Weight within tolerance | `ok` | — | reading | `in` |
| Weight outside tolerance (including a reading saved after the ±50% question) | `flagged` | `out_of_range` | reading | `needs_check` |
| "The scale isn't here" + a photo of the box (PO-02, supersedes R-05's "Can't weigh it now") | `flagged` | `no_scale` | — | `needs_check` |
| Weight copy with ref or tolerance blank or invalid | `flagged` | `no_reference` | reading | `needs_check` |
| Layout card: All here | `layout_card` | — | — | `in` |
| Layout card: Something's missing | `flagged` | `reported_missing` | — | `needs_check` |
| Layout card: "Couldn't check it" (US-RET-05 AC6) | `flagged` | `card_not_checked` | — | `needs_check` |
| check_method blank or invalid | `flagged` | `bad_method` | — | `needs_check` |
| **L-07 fallback** "Return without a photo", after ≥ 2 failed uploads, and the check **passed** | `flagged` | `photo_failed` | as read | `needs_check`. `photo_url` / `photo_file_id` blank |
| L-07 fallback, and the check had already flagged | `flagged` | its own reason (kept) | as read | `needs_check`. Photo columns blank |
| Copy is `retired` when returned (RET-10) | as above | as above | as above | **`retired`** (status not written) |

**Needs check reason shown to crew (US-CRW-04 AC1)**, from `flag_reason` on the copy's **latest counted Returns
row**:
- `out_of_range` → "Weighed 1190 g, usual 1250 g" (usual = the current `ref_weight_g`)
- `no_scale` → "No scale: check the photo" (`check.reason.no_scale`, L-06)
- `photo_failed` → `check.reason.photo_failed` (UX words it; crew also see "No photo")
- `reported_missing` → "Layout card: something missing"
- `card_not_checked` → "Layout card not checked"
- `no_reference` → "Catalogue problem: no usual weight set"
- `bad_method` → "Catalogue problem: check method not set"
- no counted Returns row, or the latest one isn't flagged → "Set by hand in the Sheet"

This replaces QA's working-out table (QA-G1-40). The reason no longer changes when the IC later edits the copy.

### 3.6 Health: counts only, no personal data (T-03, CR-02). Owner: **the app**

| Col | Header | Type | Meaning |
|---|---|---|---|
| A | `period_start` | Timestamp | Start of the counting window (that instance's previous flush) |
| B | `period_end` | Timestamp | When this row was written |
| C | `instance` | Text, 6 random characters | Which server instance (random at start-up; nothing identifying) |
| D | `saves_ok` | Whole number | Save requests that got a final answer: borrowed, returned, checked, reminded, not borrowable, lost race, already done |
| E | `saves_failed` | Whole number | Save requests answered "couldn't confirm" or "couldn't save" (`unknown` result or error) |
| F | `clashes` | Whole number | Lost races (borrow or return) |
| G | `http_429` | Whole number | Google "too many requests" answers, retried or not |
| H | `sheets_reads` | Whole number | Read calls made |
| I | `sheets_writes` | Whole number | Write calls made |
| J | `p50_save_ms` | Whole number or blank | Median server time per save in the window |
| K | `p95_save_ms` | Whole number or blank | 95th percentile |
| L | `app_version` | Text | The deployed version (for example the git commit, short) |
| M | `schema_version` | Whole number | The schema version the app ran against |
| N | `photos_ok` | Whole number | Return photos saved (including a reused one) (CR-05) |
| O | `photos_failed` | Whole number | Photo saves that ended with "The photo didn't send" (an error or `unknown`). Refusals for size or type don't count |
| P | `drive_calls` | Whole number | Drive API calls made (photos, covers, folder checks) |

### 3.7 Copy status: who changes what, and what is worked out

```mermaid
stateDiagram-v2
    direction LR
    state "in" as IN
    state "out (mirror of an open loan)" as OUT
    state "needs_check" as NC
    state "retired" as RT
    [*] --> IN: IC adds the row
    IN --> OUT: App, borrow complete
    NC --> OUT: App, borrow complete (R-04)
    OUT --> IN: App, return passed
    OUT --> NC: App, return flagged or not weighed
    NC --> IN: App, Checked all there
    OUT --> IN: App, lost race, restore what it was
    OUT --> NC: App, lost race, restore what it was
    IN --> RT: IC by hand
    NC --> RT: IC by hand
    OUT --> RT: IC by hand (lost copy)
    RT --> IN: IC by hand
```

- **Out = has an open loan** (T-04). The app treats a copy as out if and only if Loans holds an open loan for it,
  whatever the status cell says. The `out` value in the cell is a mirror written in the same batch as the loan, so
  the Sheet reads correctly to people (confirmed by BR-25 in stories v1.1).
- **The app never writes over `retired`.** On a return of a retired copy it writes nothing to status, and
  `status_after` = `retired`.
- **The app writes `in` or `needs_check` only after a return or a check**, and on Checked only when the copy has no
  open loan.
- **Borrowable** (BR-02 as changed by R-04, decided by the domain on fresh data):
  - the code is valid and unique;
  - `pilot` = `yes`;
  - status is `in` or `needs_check` (or `out` with no open loan, which is treated as `in` plus a warning);
  - not `retired`;
  - no open loan;
  - no blocking catalogue problem.
- **Worked out, never stored:** open loan; counted Returns row (`voided_at` blank); Late, Overdue and Tonight
  (BR-07, from `due_at`); "You borrowed this"; free copies of a title; the returns-box list since 6pm (CRW-07);
  report counts; "Last successful save" (the latest of `borrowed_at`, `returned_at`, `reminded_at` and
  `checked_at` on counted rows); **"2 open loans, needs a fix"** (two or more open loans for one copy, T-01).

### 3.8 Sheet settings: sharing, formats, validation and protection

| Setting | Value |
|---|---|
| Owner | The church Google Workspace account (PD-03) |
| Shared with | The IC(s) and the maintainer as Editor; the service account as **Editor**. General access **Restricted** (no "anyone with the link"). "Editors can change permissions and share" **off** |
| File → Settings | Locale **Singapore** (if your list doesn't show it, United Kingdom); time zone **(GMT+08:00) Singapore** |
| Plain text format | Games A–E, H–K; Members A–E; Loans A–E, G–J; Returns A–C, H–J, N–O; Health A–C. This stops hand edits turning phones into numbers or timestamps into dates. The template sets rows 2–2000; the runbook extends it to whole columns |
| Frozen header row | Every tab |
| **Protected: header rows** | Row 1 of Games, Members, Loans, Returns, Health and README: "Restrict who can edit": **the owner and the service account only** (US-NFR-09 AC7). The maintainer works signed in as the church owner account |
| **Protected: warn before editing** | Games column I (`status`); Members, Loans, Returns (A–O) and Health (A–P) rows 2 and below. Google calls this "Show a warning when editing this range". It slows down accidental edits and doesn't block the IC's written procedures. API writes aren't affected by warning-only protection *(to confirm at G6, check CT-L6)* |
| Data validation | Section 3.2 for Games. Dropdowns on every enum column in Loans and Returns. The template carries the dropdowns and whole-number rules; the runbook adds the custom formula rules |
| **Not allowed in app tabs** (Members, Loans, Returns, Health) | IC columns, formulas, `ARRAYFORMULA`, merged cells, sorting in place (T-04). A spill formula can make Google think the tab is longer than it is, and new rows would then land in the wrong place. **For analysis, the IC makes a separate tab** (for example `IC views`) with `=FILTER(Loans!A:K, …)` or `=QUERY(…)`, which the app ignores. For sorting, use filter views |
| Hand edits | Not on Saturdays or Sundays 5–11pm (T-04). Paper rows, erasure and "2 open loans" fixes follow the runbook |

---

## 4. Free-text sanitisation (formula and CSV injection)

This applies to every write of `Members.name` and `Members.cg`, the only free text the app stores. Codes, phones,
weights and enums are checked against strict formats and never stored as typed.

1. **Clean:** Unicode NFC; remove control characters (U+0000–U+001F, U+007F–U+009F, U+2028, U+2029); trim spaces
   at both ends; refuse anything still longer than 40 characters. Done on the server (T-07) as well as on the
   screen.
2. **Make the start harmless:** if the cleaned text starts with `=`, `+`, `-`, `@` or a full-width `＝ ＋ － ＠`,
   store it with **one apostrophe in front** (`'=HYPERLINK("x")`). Characters after the first are never changed.
3. **Write as a string only:** `userEnteredValue.stringValue`. The adapter's request types have **no formula
   field**, and the mock records the write mode so a test fails if text is ever written "as if typed"
   (H-17, CT-04).
4. **Read back:** if the stored text starts with `'` followed by one of those characters, remove that one
   apostrophe. Screens, WhatsApp messages and reports therefore show exactly what the member typed
   (US-ONB-03 AC7: "shown exactly as I typed it").
5. **Exports:** any CSV the app produces applies step 2 to every text cell.
6. **Logs:** never contain names or CGs (US-NFR-07 AC5). A save line may carry `formula_like: true`.

**Why both 2 and 3:** a string value can never run as a formula in Google Sheets. The apostrophe protects the
places beyond the app: a CSV or Excel export, and the IC retyping the cell by hand. **BA:** please reword AC7
slightly: "shown exactly as I typed it; in the Sheet it is stored as text with a leading apostrophe when it starts
with = + - or @". QA checks the exact stored form on the real Sheet at G6 (CT-L5).

---

## 5. Calls per user action

All reads use `spreadsheets.values.batchGet` (many ranges, **1 read request**) with `valueRenderOption =
UNFORMATTED_VALUE`, `dateTimeRenderOption = SERIAL_NUMBER` and `majorDimension = ROWS`. All writes use
`spreadsheets.batchUpdate` (**1 write request**, all or nothing) with `appendCells` and `updateCells` requests
and `fields = "userEnteredValue"`.

**Not used:**
- `values.append`: it guesses where a "table" ends, and can't be combined with writes to other tabs in one
  all-or-nothing call.
- `values.update` with `USER_ENTERED`: it parses text, so formulas and dates.

**Column sets** (looked up by header name):
- `LOANS_CORE` = loan_id, qr_id, phone, borrowed_at, due_at, returned_at, voided_at, request_id
- `LOANS_CREW` = all Loans columns except request_id
- `RETURNS_TAIL` = all Returns columns for the last 500 rows

**Tail** means "from row (N − 20) to the end", where N is the last data row seen in that action's fresh read.

| # | User action (stories) | Reads: what | Writes: what | Calls R / W | Cache use |
|---|---|---|---|---|---|
| A1 | **Open game page** S1 (BOR-01 to 04, RET-01, BOR-03) | Catalogue snapshot. If this browser changed this copy since the snapshot was read, the signed "recently changed" marker cookie (set by the save's answer) carries the copy's new state, and the page shows that instead (BR-23 "at once"). An unknown code triggers at most one refresh per 30 s for the whole instance (US-NFR-05 AC6) | — | **0 / 0** warm · 1 / 0 cold | Catalogue ≤30 s (no personal data) + personal index (instance memory) for "You borrowed this" |
| A2 | Phone entry, known number (ONB-01, ONB-05) | Personal index (Members) | — | **0 / 0** (1 / 0 cold) | Instance memory ≤30 s. A miss never forces a refresh (INT-G1-03); Confirm checks again |
| A3 | Add to bag, type a code (BOR-05 to 07) | Catalogue snapshot | — | **0 / 0** | Advisory only (BR-03) |
| A4 | **Confirm** (BOR-08 to 11, ONB-02, 03, 05, 06) | ① fresh: Games (all), Loans `LOANS_CORE` (all rows), Members (phone, name, cg, tc_accepted_at) · ② read-back: Loans tail, Games `qr_id` + `status` at the rows written, Members `phone` at the row written | One batchUpdate: `appendCells` Loans (1 row per copy) + `appendCells` Members (new) or `updateCells` last_borrow_at / tc_accepted_at (known) + `updateCells` Games.status = `out` per copy | **2 / 1** (+0 / 1 on a lost race or a row repair; never more: US-BOR-09 AC9) · optimised 1 / 1 | ① also refreshes this instance's snapshot and personal index |
| A5 | Check again (BOR-11 AC3, NFR-03 AC3) | Fresh: `LOANS_CORE` (or Returns tail) found by request_id, then read-back | Only the compensation, if still due | **1–2 / 0–1** | — |
| A6 | **Return** (RET-01 to 10, BOR-03) | ① fresh: Games (all), `LOANS_CORE`, Returns tail · ② read-back: Returns tail, Loans + Games keys at the rows written | One batchUpdate: `appendCells` Returns (**including `photo_url`, `photo_file_id`** from the sealed photo token, CR-05) + `updateCells` Loans.returned_at + `updateCells` Games.status = status_after (skipped when retired) | **2 / 1** (+0 / 1 on a duplicate return) · optimised 1 / 1. The photo was saved before this (A19) | ① refreshes snapshot |
| A7 | My loans S8 (BOR-13) | Personal index (open loans for this phone) + catalogue, overlaid with the marker cookie | — | **0 / 0** warm (1 / 0 cold) | Remembered phone only (R-08) |
| A8 | **Crew view**: Out now, Tonight, Needs check, Returns box, Overdue (CRW-02, 03, 04, 05, 07) | Fresh: Games (all), Members (phone, name, cg), Loans `LOANS_CREW` (all rows), Returns tail (with the photo columns) | — | **1 / 0** per open or Refresh. Automatic refresh (`GET /api/crew/snapshot?auto=1`) calls `readCrewData({optional:true})`, which answers `{skipped:true}` with **0 calls** when the limiter is near its cap (DEV-G2-16) | **Never cached** (T-06). All crew tabs come from one read in one payload (DEV) |
| A9 | **Checked, all there** (CRW-04) | ① fresh: Games status for the copy, `LOANS_CORE`, Returns tail · ② read-back keys | One batchUpdate: Games.status = `in` + Returns.checked_at on the latest counted flagged row (if there is one) | **2 / 1** · optimised 1 / 1 | — |
| A10 | **Send WhatsApp: mark reminded** (CRW-06) | ① fresh: `LOANS_CREW` for that phone, Games, Members name · ② read-back keys | One batchUpdate: reminded_at = now, remind_count + 1 on each overdue open row of that borrower | **2 / 1** · optimised 1 / 1 | — |
| A11 | **IC reports** and catalogue check (IC-06, 08, 09, 10, NFR-04 AC4) | Fresh: Games (all), Loans **without the phone column**, Returns (all), Health (all) | — | **1 / 0** per open or period change | Never cached. The phone column isn't even read, and of Members only the header row (data minimisation). Member-row issues for the catalogue check come from the catalogue read (A1), which has them all and no personal data. Columns are read by header position; if the IC moved one since the last read, the same action reads once more (2 / 0). An instance that has never read the tab reads the header rows first (2 / 0, once) |
| A12 | **Sticker print** (IC-05) | Catalogue snapshot (Games only) | — | **0 / 0** (1 / 0 cold) | — |
| A13 | IC Setup check / Mark as v1 (section 2.2, NFR-13) | `spreadsheets.get` + headers of each tab | `createDeveloperMetadata` (Mark as v1); test write = one Health row | **2 / 0–1** | — |
| A14 | Edit my details (ONB-07, Could) | ① fresh Members · ② read-back | One batchUpdate: Members name, cg | **2 / 1** | — |
| A15 | Record a paper loan (IC-11, Could) | As A4 | As A4 for one copy: `loan_id` from the `L-P` series; borrowed_at, due_at and context as entered; a `request_id` the core makes for the save (so first-row-wins and voiding work as for the app; rows typed by hand in the Sheet keep it blank). A known member's `last_borrow_at` = borrowed_at if later; a new member gets the IC's name and CG and a **blank** `tc_accepted_at` (the app's terms were never ticked) | **2 / 1** | An open loan on the copy → not saved (IC-11 AC2). IC-only: no Health save count |
| A16 | Health row (T-03) | — | `appendCells` Health, in the background | **0 / 1** per ≤5 min per active instance | — |
| A17 | Instance start, then every 10 min | `spreadsheets.get` (section 2.2) | — | **1 / 0** | Instance memory |
| A18 | PIN attempts, rate-limit counters (CRW-01, T-05) | — | — | **0 / 0** | Never touch the Sheet |
| A19 | **Save a return photo** (CR-05, PO-02): `POST /api/return/photo` | — (Drive: `files.list` by request_id) | Drive: `files.create` multipart upload (+ month folder once a month) | **Sheets 0 / 0** · Drive 2 calls (section 15.4) | Month folder ID in instance memory |
| A20 | **Crew or IC opens a photo** (Needs check, returns box, reports): `GET /api/photo/<sealed ref>` | — | — | **Sheets 0 / 0** · Drive 1 download | Phone's private HTTP cache (15.6) |
| A21 | **Cover picture**: `GET /img/cover/<qr_id>?v=…` (CR-06) | — | — | **Sheets 0 / 0** · Drive 0–1 (only on a CDN cache miss) | Vercel CDN, 1 day (15.7) |
| A22 | **IC home (S11a)**: last save, today's Health, schema (DEV-G2-17) | `readIcStatus`: the header rows of every tab, Health, and the key, timestamp, voided and returned columns of Loans and Returns; the last 300 Health rows are summed | — | **1 / 0** (2 / 0 on an instance's first read) | Never cached. No member data is read |
| A23 | **IC Photo check** (orphans, missing photos) | `readReportData` | Drive: `files.list` per month folder (paged). **Lists only**; the app never deletes photos, the IC does it by hand (NFR-17 AC6, AC7) | **1 / 0** · Drive 1–3 | — |

---

## 6. Writes: the commit algorithm (T-01)

### 6.1 Rules every write follows

1. **Fresh read first.** Decide only on data read during this action, never on a cache.
2. **One write.** Everything the action changes, across tabs, goes in **one** `spreadsheets.batchUpdate`. Google
   checks every request first, applies them in order, or applies none.
3. **Find rows by key, in the fresh read.** Row numbers are used only within the same action. Keys:
   - Games: `qr_id`
   - Members: `phone`
   - Loans: `loan_id` + `qr_id`, or `request_id`
   - Returns: `loan_id` + `qr_id`, or `request_id`
4. **Read back** and decide the outcome from what the Sheet now holds. Also check that every cell written to a
   known row still sits on the expected key.
5. **Success is shown only after the read-back** (US-NFR-03 AC4).
6. **Never delete or blank a row.** A losing attempt is voided (`voided_at`) by the request that made it.
7. **Write only owned columns** (BR-18 plus T-02). Never row 1, never formatting.
8. **One `now`** per save (DEV-G2-01, K-12). The request carries the app's clock for its namespace as a function
   (`now: () => SgTimestamp`, H-02). The core calls it **once**, after the fresh read and checks, right before
   building the write. That one value is used for `borrowed_at`, the due day (via `CheckoutRules.stamp`),
   `context`, `tc_accepted_at`, `returned_at` on both tabs, and any `voided_at` or repair in the same save.
   - 429 retries and the re-send after an "unknown" lookup send the same body.
   - Replays never call it.

### 6.2 Confirm, step by step

0. **The phone** holds a `request_id` for the current bag. It is made when the bag first reaches Confirm, kept
   through double taps, retries, Back-then-Confirm and Check again, and replaced as soon as the bag changes
   (T-01). It is sent with Confirm as a visible field (H-14).
1. **Check inputs on the server** (T-07): codes are canonical and unique; the due **choice** (`tonight`, `sunday`
   or a `date`) is well formed; the phone comes from the remembered-phone cookie or the pending sign-up; the T&C
   tick is there when needed; name and CG pass section 4.
2. **Fresh read** (1 read, A4 ①). It also refreshes this instance's snapshot and personal index.
3. **Already saved?** Look for this `request_id` in Loans.
   - Found, not voided → go to step 6 without writing (a replay).
   - Found and all voided → answer **lost race** for the copies that now have another open loan.
   - Found with a different set of copies (tampering or a bug) → refuse as a bad request and log it.
4. **Borrowable?** For each copy, apply the domain's rule (section 3.7) to the fresh Game and its open loans. If
   any copy is blocked → answer **not borrowable** with the reason per copy. **Nothing is written** (BR-04).
5. **Write** (1 write, all or nothing):
   - **Stamp first:** `now = req.now()` (once), then `rules.stamp(now, due)` → `dueAt` + `context`. If it answers
     `due_stale` (a picked date no longer in the future, or `sunday` at a weekend) → answer **due_stale**:
     nothing written (BOR-08 AC5; CT-35).
   - `appendCells` Loans: one row per copy. `loan_id` = section 6.10; `borrowed_at` = now; `due_at`; `context`;
     `request_id`; blanks elsewhere.
   - Members: `appendCells` a new row (phone, name, cg, tc_accepted_at = now, last_borrow_at = now), or
     `updateCells` the known member's row (last_borrow_at = now, plus tc_accepted_at = now when the T&C was
     ticked in this flow).
     - **If the request says `new` but the fresh read finds the phone** (the personal index was up to 30 s old),
       the first matching row is **updated** like a known member with the terms ticked; name and CG stay
       unchanged (DEV-G2-06, ONB-05 AC3, CT-34).
     - The result says `memberRow: 'appended' | 'updated'`.
   - `updateCells` Games.status = `out` on each copy's row. Skipped if the fresh status was `retired`, which step
     4 rules out anyway.
   - **Barrier point** `confirm.afterCheck` (H-07) sits just before this write, in mock mode only.
6. **Read back** (1 read; as built it reads the five tabs whole, which is still one call: DEV build note D-7). For each copy in the
   request, find the **top-most open row** in Loans for that `qr_id`.
   - If this request's `request_id` has more than one block of rows (a retry while the first attempt was still in
     flight), only the **top-most block** counts. Lower blocks are voided in step 7 by whichever request sees them.
   - **Won** = for every copy, the top-most open row belongs to this `request_id` (top block).
   - **Keys in place** = each Games row written still holds its `qr_id`, and the Members row written still holds
     the phone.
   - **loan_id unique** is only *noted*, never repaired: a duplicate goes to the log and the background check
     (6.9, US-BOR-09 AC6).
7. **Decide.** At most **one** extra write in any case (US-BOR-09 AC9); a void and a repair share it.

| Read-back finding | Extra write (one batchUpdate) | Answer to the phone |
|---|---|---|
| Won, keys in place | — | **Borrowed** (loan_id, due, games) |
| Lost on one or more copies | `voided_at` = now on all our rows. For each of our copies that now has no other open loan, put status back to what step 2 saw (`in` or `needs_check`) | **Lost race**: "Just borrowed by someone else". The phone offers "Remove it and confirm the rest" with a **new** request_id (BOR-10) |
| Lower duplicate block of our own request_id | `voided_at` on that block | Same as the top block's outcome |
| Keys moved (a hand sort or insert during the save) | Write the intended status to the copy's real row, and put back the moved copy's status from step 2's data | Outcome as above. IC banner "A status was written to the wrong row and repaired: check BG-…" |
| Read-back failed (timeout or error) | — (the background check and Check again retry it) | **Unknown**: "We couldn't confirm it was saved", with Check again |

8. **If the extra write itself fails:** the outcome is still known and is answered truthfully. A background step
   (`after()`) retries it up to 3 times, **within 15 s** (`backgroundRetryBudgetMs`, DEV-G2-08). If it still
   fails, the phone's Check again and the background check on the next crew or IC read take over. The background
   check shows "2 open loans, needs a fix" (section 6.9).

**Why "first row wins" is safe:**
- Each request reads *after* its own write lands.
- The earlier writer can't find a rival above its own rows, and a later writer always sees the earlier rows.
- So at most one request wins each copy.
- This rests on two Google behaviours, proven on the real Sheet at G6 (CT-L1):
  1. separate writes are applied one after another;
  2. a read sent after a write's answer sees that write and every earlier one.
- The batchUpdate reference warns that collaborators' edits can change "your changes". That is exactly why the
  outcome comes from the read-back, not from the write's answer.

### 6.3 Confirm sequence (with the clash, 429 and retry paths)

```mermaid
sequenceDiagram
    autonumber
    participant P as Phone (bag with request_id)
    participant A as App server
    participant S as Google Sheet
    P->>A: Confirm (request_id, bag, due date)
    A->>A: Check inputs on the server
    A->>S: values.batchGet fresh (Games, Loans core columns, Members)
    alt request_id already in Loans
        A->>S: values.batchGet read-back (Loans tail)
        A-->>P: Same answer as the first time (Borrowed, same loan_id)
    else a copy is not borrowable
        A-->>P: Not borrowed, reason per copy (nothing written)
    else every copy borrowable
        A->>S: spreadsheets.batchUpdate, one all-or-nothing write
        Note over A,S: Append Loans rows, append or update Members, status out mirror
        alt Google answers 429 (nothing applied)
            loop up to 3 more tries, waits about 0.5 s, 1 s, 2 s with jitter
                A->>S: the same batchUpdate again
            end
        else timeout or server error (may have applied)
            A->>S: values.batchGet, look for rows with this request_id
            Note over A: Not found means not applied, so send the write once more
        end
        A->>S: values.batchGet read-back (Loans tail, Games and Members keys)
        alt our rows are the first open rows for every copy
            A-->>P: Borrowed (loan_id, due)
        else another checkout's row is above ours for a copy
            A->>S: spreadsheets.batchUpdate (voided_at on our rows, restore other copies' status)
            A-->>P: Just borrowed by someone else, remove it and confirm the rest
        else read-back failed
            A-->>P: We couldn't confirm it was saved (Check again)
        end
    end
    opt no answer within 15 s, or the answer was lost
        P->>A: Check again (same request_id)
        A->>S: values.batchGet, find rows by request_id, then read back
        A-->>P: Borrowed, or Just borrowed by someone else, or Not saved yet (send again with the same request_id)
    end
```

Two phones racing for one copy (any server instances):

```mermaid
sequenceDiagram
    participant J as Jun's phone
    participant M as Mei's phone
    participant A as App server instances
    participant S as Google Sheet
    J->>A: Confirm BG-012-B (r-jun)
    M->>A: Confirm BG-012-B (r-mei)
    A->>S: fresh read for r-jun, BG-012-B is free
    A->>S: fresh read for r-mei, BG-012-B is free
    A->>S: write for r-jun, lands as row 232
    A->>S: write for r-mei, lands as row 233
    A->>S: read-back for r-jun, top open row for BG-012-B is 232, mine
    A-->>J: Borrowed L-023218
    A->>S: read-back for r-mei, top open row is 232, not mine
    A->>S: voided_at on row 233
    A-->>M: Just borrowed by someone else
```

### 6.4 Return

1. The Return form carries its own `request_id`, made when that copy's Return screen opens and kept on resubmits.
   **The photo goes first** (CR-05, section 15.4).
   - The phone has already saved the photo under that request_id and holds a sealed photo token.
   - The server unseals it and checks that its `requestId` and `qrId` match this return.
   - No token (except `via = paper`) → refused before any call (`bad_request`, C-26).
2. **Fresh read:** Games, `LOANS_CORE`, Returns tail.
   - `request_id` already in a counted Returns row → answer with the stored result (a replay).
   - No open loan for the copy → **no open loan** ("This copy is already checked in", RET-01 AC3). Nothing is
     written.
3. The domain evaluates the check against the fresh Game (section 3.5 table; ref weight never sent to the phone).
   The adapter applies "retired stays retired".
4. **Barrier point** `return.afterCheck`. Then **write** (1 batchUpdate):
   - `appendCells` Returns (all columns, including `photo_url` and `photo_file_id`; `return_via` = `scan`, or
     `reborrow` on the BOR-03 path with play_again = `skipped`);
   - `updateCells` Loans.returned_at = now on the open loan's row;
   - `updateCells` Games.status = `status_after`, unless the copy is retired.
5. **Read back:** the Returns tail for (loan_id, qr_id), plus the keys at the Loans and Games rows.
   - Our row is the top counted row → **returned**.
   - Another counted row is above ours (someone else returned it first) → one batchUpdate: `voided_at` on our row,
     Loans.returned_at = the winner's `returned_at`, Games.status = the winner's `status_after`. Answer **already
     returned** ("This game has just been checked in. Thanks!", RET-09 AC6).
   - Unknown → as in Confirm.

### 6.5 Checked, all there (CRW-04)

1. **Fresh read:** Games status for the copy, `LOANS_CORE`, Returns tail.
2. If the status isn't `needs_check`, or the copy has an open loan → **already done** (AC8). Nothing is written.
3. **Barrier point** `checked.afterCheck`. **Write:** Games.status = `in`, and `checked_at` = now on the copy's
   latest counted flagged Returns row with no `checked_at` (if there is one; else status only).
4. **Read back** the keys. Two crew tapping together write the same values, which is harmless; the later
   `checked_at` stays.

### 6.6 Send WhatsApp: mark reminded (CRW-06)

1. The crew list holds an opaque reference per borrower, never the full phone (BR-22, DEV-G1-21). The server turns
   it back into the phone.
2. **Fresh read:** that phone's open loans (`LOANS_CREW`), Games, Members name. The domain picks the loans that are
   Overdue now and not retired.
   - None left → **nothing to remind** ("Jun has returned everything", AC4).
3. **Barrier point** `remind.afterCheck`. **Write:** on each chosen row, `reminded_at` = now and `remind_count` =
   (value read + 1).
4. **Read back** the keys. The answer carries the loans marked, so the app can build the `wa.me` link and the
   message from the template file. Two crew sending at once may undercount `remind_count` by 1 (accepted).

### 6.7 Check again: resolving "saved, but the answer was lost"

The phone keeps the `request_id` of any save that didn't get a final answer. **Check again** sends that same
`request_id`:

| What the Sheet holds for that request_id | Answer | Writes |
|---|---|---|
| Counted rows that win (read-back as in 6.2 step 6) | The original success (same loan_id, or the same return result) | none, or a pending repair |
| Counted rows that lose | Lost race / already returned | Void our rows (if not already voided) |
| Only voided rows | Lost race / already returned | none |
| Nothing | **Not saved yet**. The phone may send the same request again (same request_id). If the first attempt lands late, step 6's duplicate-block rule keeps one | none |

### 6.8 The allowed end states (answers QA-G1-02)

The **commit point** is the one batchUpdate in step 5. After any Confirm, including one with failures, the Sheet
is in exactly one of these states for that `request_id`:

| State | Loans rows | Games.status | Members | Counted as | Seen by the borrower |
|---|---|---|---|---|---|
| **Untouched** | none | unchanged | unchanged | nothing | "Not borrowed yet. Your bag is kept." |
| **Complete** | all copies, one loan_id, not voided | `out` | new row, or last_borrow_at updated | open loans | Borrowed |
| **Voided** (lost the race) | all copies, `voided_at` set | restored for uncontested copies | **a new member's row stays** (they did tick the terms and confirm), and last_borrow_at stays updated | nothing | "Just borrowed by someone else" |
| **Unverified** (written; the read-back hasn't happened yet) | all copies, not voided | `out` | written | open loans | "We couldn't confirm it was saved", Check again |

- Unverified always ends as Complete or Voided once the read-back happens (Check again, or the background retry).
  If neither ever runs and it was the loser, the background check shows "2 open loans, needs a fix" (section 6.9).
- A half-written state can't exist, because the write is atomic. The app never deletes or blanks rows to reach a
  state.
- These match BR-04. The Members row kept on Voided is confirmed by US-ONB-03 AC5 (INT-G1-21).

### 6.9 Background checks and "2 open loans, needs a fix" (T-01)

These run on every fresh crew or IC read (A8, A11), plus a light pass after each save (`after()`, read-back data
only). Findings are **shown**, never fixed automatically, except a request voiding its own rows:

- two or more open loans for one copy → crew Out now and the catalogue check show **"2 open loans, needs a fix"**
  (runbook step 14 says how the IC fixes it);
- a loan_id used by two different checkouts → catalogue check (T-08);
- a status mirror that disagrees with Loans → catalogue check (US-NFR-11 AC4);
- a hand-typed timestamp format, a phone stored as a number, a duplicate Members phone, a Loans row whose qr_id
  isn't in Games, or a cell holding a formula → catalogue check;
- the number of voided rows → IC tools (for information).

### 6.10 loan_id generation (T-08 "random suffix-safe": proposal for the INT + DEV G3 agreement)

- **Form:** `L-` + **running number**, zero-padded to at least 4 digits, + **2 random digits**:
  - examples: `L-023147` (running number 0231, suffix 47), `L-999905`, `L-1000063`;
  - it meets US-NFR-09 AC4 ("L- followed by at least 4 digits");
  - paper rows keep `L-P0001…` and are never issued by the app.
- **Running number** = 1 + the highest running number among app IDs (`^L-[0-9]{6,}$`; the running number is every
  digit except the last 2) in the fresh read, **voided rows included**, so it is never reused. Always worked out as
  a number, never by sorting text (QA-G1-53): after `L-999905` comes `L-1000063`.
- **Suffix** = 2 digits drawn at random (crypto random) per attempt.
- **Why the suffix:**
  - Without it, two checkouts of *different* copies saved within about 1.5 s of each other read the same highest
    number and get the same ID.
  - At the peak profile that is roughly once every 3 game nights.
  - With the suffix, a duplicate needs that **and** the same 2 digits: about 1 in 100 of those, so roughly once in
    several years of pilot volumes.
  - BR-18 doesn't allow rewriting loan_id, and US-BOR-09 AC9 allows only one extra write (for voiding). So the app
    **never renumbers**.
- **If a duplicate happens anyway:** the read-back notes it in the log, and the background check and catalogue check
  list "Duplicate loan ID, needs a fix" (US-BOR-09 AC6). Rows are never merged. Everything keeps working, because
  every app key is `loan_id` + `qr_id` or `request_id`.
- The **request key**, not loan_id, is what retries use.
- The Borrowed screen shows the loan_id as stored. UX may space it for reading ("L-0231 47"), but crew and the IC
  always see the stored form in the Sheet.

---

## 7. Caching and sync times

| What | Contents | Where | Longest age | Refreshed by | Personal data |
|---|---|---|---|---|---|
| **Catalogue snapshot** | Games (all columns, including `cover_url`); per copy: whether it's open, `loan_id`, `due_at`, number of open loans; data issues | **Each instance's memory**. No shared cache in v1 (DEV-G2-10) | **30 s** (T-06) | Any fresh read on that instance (A4, A6, A9, A10 refresh it); otherwise the first request after 30 s. Only one refresh runs at a time | **None** |
| **Personal index** | Members (phone, name, cg, tc_accepted_at); the phone on each open loan | **Each instance's memory only**, never shared, never logged | 30 s | The same reads | Yes, memory only |
| Column map, tab IDs, schema status | From `spreadsheets.get` and header rows | Instance memory | 10 min (headers are re-read with every read) | Start-up, every 10 min, any 400 answer, Setup check | No |
| Google access token | Short-lived token | Instance memory | Until 5 min before it expires | `google-auth-library` | Secret |
| Crew and IC lists | **Not cached** (T-06) | — | Fresh on every open and Refresh | — | — |
| Photo folder status, month folder IDs | Drive `files.get` / `files.list` (+ `about.get`, CR-09) | Instance memory | 10 min (status); until the month changes (folder IDs) | Start-up, Setup check, a 404 from Drive. **CR-09 (US-IC-01 AC6):** every Drive answer on that instance also sets the status's connection at once: a refused token → disconnected, any call that works → connected (the 10-min full re-read stays) | No |
| Return photos (viewer) | The JPEG | The crew or IC phone's **private** HTTP cache only (`Cache-Control: private, max-age=86400, immutable`) | 1 day | — | Treated as private |
| Cover pictures | The image | Vercel CDN + phones (`public, max-age=86400, s-maxage=604800`). The address carries a hash of `cover_url`, so a new cover shows on the next load | 1 day / 7 days | A new `cover_url` | No |

**What appears where, and how fast:**

| Change | Member pages (S1, bag, My loans, stickers) | Crew and IC views |
|---|---|---|
| IC edits a Games row (title, zone, video, weights, pilot, retired) | Within **30 s** (+ the request time) | **On the next open or Refresh** |
| IC adds a new copy (pilot = yes) | Within 30 s; the sticker can be printed at once from IC tools | Next open |
| A save by another phone | Within 30 s | Next open or Refresh |
| A save by **this** phone | **At once** (BR-23). The save's answer sets a signed, HttpOnly "recently changed" cookie holding the new state of up to 10 copies (qr_id, open or not, loan_id, due, whether it's this phone's). Pages overlay it until the snapshot is newer than the cookie. **0 extra reads** | — |
| Renamed or added header | Next read (headers come with every read) | Next read |
| Renamed tab, or Mark as v1 | Within 10 min, or at once on Setup check | Same |

**Forcing fresh:** crew and IC never need to, because their lists are always fresh. The Refresh button is simply
another fresh read (1 read). Auto-refresh on crew screens: every **60 s** by default (UX-14), paused while the tab
is hidden, stopped after 30 minutes idle. Member pages have no force button; a test scan 30 s after an edit shows
the change.

---

## 8. Error handling

### 8.1 Time limits

- Each Google call: **6 s** (`SHEETS_CALL_TIMEOUT_MS`).
- Each save on the server, retries included: **12 s** (`SAVE_BUDGET_MS`).
- The phone: "Still saving…" at 3 s and "We couldn't confirm it was saved" at 15 s (US-NFR-03).

### 8.2 Backoff with jitter

Retry *n* (1, 2, 3, for reads and writes alike; v0.5 dropped the 4th read retry, which rarely fitted the budget)
waits `base/2 + random(0, base/2)`, where `base = min(4 s, 0.5 s × 2^(n−1))`:
- roughly 0.25–0.5 s, 0.5–1 s, then 1–2 s;
- **at most 4 s per wait**;
- a `Retry-After` header is honoured up to 4 s; a longer one means stop and answer at once;
- no new attempt starts unless the time used + the next wait + 1.5 s fits inside the 12 s budget.

### 8.3 What each answer means

| Google's answer | Applied? | Reads | Writes | Shown to the user |
|---|---|---|---|---|
| 200 | yes | — | Go on to the read-back | — |
| **429** RESOURCE_EXHAUSTED | No | Retry with backoff | **Retry the same body** with backoff (safe: nothing applied) | When the budget runs out: "We couldn't save it. Nothing was saved. Try again." The phone keeps the bag (same request_id) |
| 400 INVALID_ARGUMENT | No (all or nothing) | Refresh the column map, retry once | Refresh the map and **redo the whole action from the fresh read** once | If it happens again: "The app is paused…" + IC banner (layout problem) |
| 401 / 403 | No | No retry | No retry | "Couldn't reach the list…" + IC banner "Sharing or key problem: see runbook step 7 or 12" |
| 404 | No | No retry | No retry | Same, with "check SHEET_ID" |
| 500 / 502 / 503 / 504 | **Maybe** | Retry with backoff | **Find rows by request_id first**: found → read-back; not found → retry | — |
| Timeout or network error | **Maybe, and it may still land later** | Retry with backoff | **Never sent again** (DEF-05): find rows by request_id with backoff inside the budget; found → read-back; not found → **Unknown** (Check again). A second save with the same request_id on this instance waits for the earlier write first; a copy that lands late anyway is voided by the instance that sent it | — |
| Answer lost after the write applied | Yes | — | The phone's Check again (6.7) finds it | Borrowed / Returned |

### 8.4 Partial failures across steps

The write itself can't be partial. Between steps:
- **Write applied, read-back failed:** answer Unknown; the background retries the read-back; Check again resolves
  it.
- **Lost, but the void failed:** answer the truth ("Just borrowed by someone else"); the background retries the
  void, then the background check shows "2 open loans".
- **Return applied, read-back failed:** as for Confirm.

### 8.5 Other rules

- **`READ_ONLY`:** every save is refused before any Google call, with "The app is paused. Please use the paper
  sheet."
- **Error references** (US-NFR-03 AC7): the first 6 characters of the request_id after `r-`, shown to the user and
  written in the log line. A save that went through can be found in the Sheet by its request_id; a failed one, in
  the Health counts.

---

## 9. Health tab and observability

### 9.1 Health rows (T-03)

- Each server instance keeps counters in memory (section 3.6).
- After any request, if at least `HEALTH_INTERVAL_MINUTES` (5) have passed since its last Health row **and** a
  counter isn't zero, the instance appends one row in the background (`after()`). That is 1 write, at the lowest
  priority in the limiter.
- If the append fails, **that window's counts are dropped** (US-NFR-14 AC3). A Health write never delays or fails
  a member's or crew member's save. A window may also be lost when an instance shuts down (accepted; the crew tally
  covers it, US-NFR-14 AC7).
- **Saves** = Borrow, Return, Checked and reminder attempts. **Failed** = ended with "We couldn't confirm it was
  saved" or an error, not refused by a rule (US-NFR-14 AC5).
- **The core counts its own saves** (`recordSaveOutcome` was removed, DEV-G2-07).
  - One count per request_id per instance; replays and Check again add none.
  - IC-only writes (paper loan, member edit, Mark as v1, test write) don't count.
- **Photos** (CR-05) are counted in `photos_ok` / `photos_failed`, and every Drive call in `drive_calls`. The photo
  store adds them to the same per-instance counter (`HealthCounter`). A photo save that fails (error or `unknown`)
  also counts in `saves_failed`, because the return couldn't be saved (US-NFR-17 AC10).
- **De-dupe (A3):** within one window, `saves_failed` counts a request_id at most once, and `saves_ok` at most once.
  So "failed, Send again, saved" = 1 failed + 1 ok: NFR-04 AC1 measures "first time". Every failed upload still
  counts in `photos_failed`. De-duplication is per server instance (`adapter-interface.md` 0.3).
- The Health `instance` column is 6 random characters per server process in production. In test mode it is the
  test instance name (H-20).
- Health rows hold counts and times only. Never a phone, name, CG, qr_id or loan_id.

**US-NFR-04 AC1 measure:** success rate = Σ`saves_ok` ÷ (Σ`saves_ok` + Σ`saves_failed`) over rows whose
`period_end` falls on a Saturday or Sunday, 17:00–23:00 SG. A lost race counts as ok, because the system answered
correctly. `pilot-measures.md` (QA) gives the IC the filter steps.

### 9.2 Logs (JSON lines to stdout; Vercel keeps them about 1 hour)

One line per Google call and one per save:

```json
{"t":"2026-11-08T21:15:03+08:00","lvl":"info","evt":"save","action":"confirm","ref":"k3x9qa","qr_ids":["BG-012-B"],"loan_id":"L-0232","outcome":"borrowed","ms":1180,"reads":2,"writes":1,"retries":0,"http":[200,200,200],"instance":"a1b2c3","formula_like":false}
```

No names, CGs or phones, ever (US-NFR-07 AC5).

### 9.3 IC tools → Setup check / status panel

- Sheet reachable (yes/no and when last checked)
- Schema status and tab and header problems (section 2.2)
- Last successful save (section 3.7)
- Today's totals from Health
- The last 429 (time)
- Number of voided rows
- **Photo folder** status (15.3): OK (shared drive) / not found / not in a shared drive / no permission
- Today's photo saves and failures (Health `photos_ok`, `photos_failed`); links to Photo check and Check covers (15.5,
  15.7)
- Active banners

The light read behind S11a is `readIcStatus` (A22). Full reports use `readReportData` (A11).

---

## 10. Quotas and peak load

### 10.1 Limits (checked on Google's pages, 24 Oct 2026)

- **60 read requests and 60 write requests per minute, per user per project.** The one service account is the
  user.
- 300 + 300 per project.
- A batch = 1 request. No daily limit.
- 429 when over; the limit refills within a minute.
- Keep each request to about 2 MB or less.

The app's targets are **≤ 48 reads and ≤ 48 writes in any minute** (80%, US-NFR-05 AC2 as restated, QA-G1-50).

### 10.2 Calls per action

From section 5. "Opt." = the read-back comes inside the write's answer (`SHEETS_READBACK_IN_RESPONSE`).

| Action | Reads | Writes | Reads (opt.) |
|---|---|---|---|
| Confirm, Return, Checked, Send WhatsApp | 2 | 1 | 1 |
| …extra after a lost race or an ID clash | 0 | +1 | 0 |
| Crew view open or Refresh, IC report | 1 | 0 | 1 |
| Game page or My loans for a copy this phone just changed | 0 (marker cookie, section 7) | 0 | 0 |
| Catalogue top-up (instance with no save in the last 30 s) | 1 per 30 s | 0 | same |
| Instance start / every 10 min | 1 | 0 | same |
| Health row | 0 | 1 per ≤5 min per active instance | same |
| Game page, bag, phone lookup, stickers, PIN (warm) | 0 | 0 | 0 |
| IC home (`readIcStatus`) | 1 | 0 | 1 |
| Return photo, photo view, cover | 0 (Drive calls are separate: section 15.10) | 0 | 0 |

### 10.3 Peak sums

Assumptions:
- Each person makes one save. That is cautious, because a group shares one Confirm.
- The worst minute holds 30% of a 15-minute rush.
- At the end of the night there are 2 returns for each borrow.
- 10% extra for retries.
- 3 server instances.
- Gate latency: 400 ms per call normally, 1 s under stress (D-02).

| Line in the worst minute | Scenario A: the lead's brief (40 people in 15 min, crew view on 2 phones auto-refreshing every 30 s) | Scenario B: US-NFR-05 profile (30 saves in 10 min, 20 scans in 2 min, 1 crew phone at 60 s) |
|---|---|---|
| Saves | 12 (8 returns + 4 borrows) → 24 R · 12 W | 8 → 16 R · 8 W |
| Crew view auto-refresh | 4 R | 1 R |
| Crew Refresh taps | 1 R | 1 R |
| Crew actions (1 Checked, 1 WhatsApp) | 4 R · 2 W | 0 |
| Rescans of copies just changed | 0 (marker cookie) | 0 |
| Catalogue top-ups | 2 R | 2 R |
| Instance start | 1 R | 1 R |
| Lost race | 1 W | 0 |
| Health | 1 W | 1 W |
| **Subtotal** | **36 R · 16 W** | **21 R · 9 W** |
| **With 10% retries** | **≈ 40 R · 18 W** (opt.: 24 R) | **≈ 23 R · 10 W** (opt.: 14 R) |
| Against 48 / 60 | ✔ inside 48 (opt.: wide margin) | ✔ wide margin |

- **Average over scenario A's 15 minutes:** about 12 reads and 4 writes a minute.
- **US-NFR-05 AC5, "keeps up with 20 saves a minute":**
  - at 20 saves a minute, the saves alone make 40 reads + 20 writes;
  - instance start and 1 crew Refresh tap add 2 reads;
  - with 10% retries: **≈ 46 R · 24 W**;
  - that fits inside 48, with the limiter shedding automatic crew refreshes first, as US-NFR-05 AC10 allows.
- **With the optimised read-back (after G6):** 20 saves ≈ 26 R; the ceiling rises to about **40 saves a minute**,
  where reads and writes both reach 48.
- **Speed (US-NFR-02 AC1):** Confirm makes 3 Google calls one after another. At 400 ms that is 1.2 s of Sheets time
  (3 s at the 1 s stress setting), within the 3 s p75 and 6 s p95 targets. Optimised, it is 2 calls (0.8 s / 2 s).
- **Payload at 5,000 rows:**
  - Confirm's fresh read: `LOANS_CORE` ≈ 0.4 MB + Games ≈ 30 KB + Members ≈ 100 KB;
  - crew read ≈ 0.6 MB;
  - IC report ≈ 1.2 MB.

  All are under Google's 2 MB guide. The read-back tail is a few KB. The yearly archive (section 11) keeps the tabs
  well below 5,000 rows.
- **CR-05 / CR-06 change nothing in these Sheets numbers.**
  - The photo columns ride in the Return's one write.
  - Photos and covers use the Drive API, which has its own, much larger quota (section 15.10).

### 10.4 The app's own limiter and levers

- Each instance counts its own reads and writes over a rolling 60 s. Near 48 (from 42 reads on), it **drops
  optional reads first**: automatic crew refreshes are answered `{skipped:true}` with no call, and the screen shows
  "Couldn't refresh" (`net.stale`, DEV-G2-16, NFR-05 AC10). It **never drops saves**.
- **Levers if the pilot's Health rows show lasting 429s, in order:**
  1. Turn on `SHEETS_READBACK_IN_RESPONSE` (once G6 has proven it).
  2. Crew auto-refresh to 120 s.
  3. Ask for a higher quota in the Cloud console (free, not guaranteed).
  4. Only then, with the PO, a CR for something bigger.

---

## 11. Backup and disaster recovery

| Measure | How | When | Owner |
|---|---|---|---|
| **Version history** | Google keeps it automatically (File → Version history). The maintainer **names a version** before any risky change ("Before schema v2", "Before batch 1") | Always on | Maintainer |
| **Copy of the whole Sheet** | File → Make a copy → into the restricted Drive folder `BGQR backups`, named `BGQR backup YYYY-MM-DD`. Keep the last 8 weekly and 12 monthly copies. Copies hold personal data: same restricted sharing, deleted under the retention rule | **Weekly** during the pilot (Monday debrief); monthly after; and before each rollout batch, schema change or bulk edit | Maintainer |
| **Pause switch** | `READ_ONLY=true` + redeploy (about 1 minute). The paper sheet takes over | During any repair | Maintainer |
| **Fix a few rows** (preferred) | Open the old version, copy the affected rows' values, paste them into the live Sheet (paste values only). Saves made after that version are kept | Accidental edits or deletions | Maintainer / IC |
| **Whole-Sheet restore** (last resort) | `READ_ONLY=true` → make a copy of the damaged Sheet → "Restore this version" → re-enter the loans and returns made after that version, from the damaged copy and the paper sheet → `READ_ONLY=false`. **Restoring a version throws away every save made after it**, so it is never the first choice | The Sheet is badly damaged | Maintainer |
| Deleted Sheet | The owner restores it from Drive's Bin (30 days) | — | Owner |
| Lost or leaked key | Rotate it (runbook step 12) and delete the old key | At once | Maintainer |
| **Restore drill** | On a **copy** of the Sheet: delete 3 Loans rows, recover them from version history, check the app. Time it | Before G6, and again at G9 (the maintainer unaided) | Maintainer |
| Yearly archive | In the January monthly review, with `READ_ONLY=true`: move closed (returned or voided) Loans rows older than 12 months, their Returns rows, and Health rows older than 12 months into `BGQR archive <year>`, a separate file. The only planned row removal | Yearly | Maintainer + IC |

**Targets:** no confirmed save is ever lost when the "fix a few rows" route is used. The app is back within 30
minutes after a whole-Sheet restore, with the paper sheet covering the gap.

**Photos** (CR-05) live in the shared drive, not in the Sheet:
- the weekly Sheet copy doesn't include them;
- trashed photos stay in the shared drive's trash for 30 days, and a Manager can restore them there;
- photos aren't backed up separately, because they're short-lived evidence (retention, section 15.9);
- after a whole-Sheet restore, photos made since that version stay in Drive and show as orphans in Photo check
  (15.5) until their returns are typed back in.

---

## 12. Schema change process

1. **Propose:** a CR in `gate-log.md` naming the new columns (always **to the right**, new names) or new allowed
   values, and why. Never rename, remove or reuse a column, or change what a value means.
2. **Expand:** one code change updates `integration-spec.md`, the adapter types, the mock fixtures, the contract
   tests and `sheet-template.xlsx`. That app release lists **both** versions as supported (section 2.2): it reads
   the new columns when they exist, and writes them only when they exist.
3. **Deploy** that app version (Monday to Thursday only, plan section 9).
4. **Change the Sheet:**
   - name a version and make a copy (section 11);
   - add the columns with the exact header names;
   - set their format, validation and protection (runbook step 8);
   - open IC tools → Setup check → **Mark as v*N***. The app checks every header first.
5. **Contract:** a later release may require the new version and remove the old-version support.
6. **Never** on Saturday or Sunday 5–11pm, or during the Christmas freeze (19 Dec – 3 Jan).

---

## 13. Requests to other roles

**Lead**
1. Settled at G2/G3:
   - loan_id scheme (6.10, co-signed by DEV);
   - setting names (`architecture.md` §9: `ADAPTER`, `PUBLIC_BASE_URL`, `TC_EFFECTIVE_AT`, `GOOGLE_SA_EMAIL`,
     `GOOGLE_SA_KEY`, `TEST_HOOK_TOKEN`);
   - the free-text guard (co-signed by DEV).
2. Approve **H-22** (Drive mock control) as a T-09 addition (`adapter-interface.md` 6.3).
3. **Put to the PO:**
   - a photo-less fallback when Drive is down (15.8);
   - the 90-day photo retention proposal, for the privacy pack (15.9).
4. Earlier note on the free-text guard in section 4. It adds a leading apostrophe in the Sheet, so a stored name differs
   from US-ONB-03 AC7's "stored exactly as typed" by one character, while screens show it exactly. Your G2 brief
   asked for this sanitisation. If you prefer exact storage, it is a one-line switch in the core, and the CSV-export
   risk stays with the IC guidance.

**Business analyst** (stories v1.1 already cover my earlier requests: BR-02, BR-04, BR-18, BR-25, BR-26, BR-27,
CRW-04 AC1, NFR-04 AC1, NFR-05, NFR-09, NFR-14)
1. `card_not_checked` is confirmed and added to the contract (3.5).
2. US-ONB-03 AC7: the wording point in Lead item 3 above.
3. US-NFR-09 AC4: give the loan_id example as `L-023147` (6.10) once G3 agrees it.

**Lead app developer:** see `adapter-interface.md` section 7. In short:
1. The layered adapter: a shared core, plus mock and Google transports.
2. Folder ownership (CR-01).
3. The IC Setup check page.
4. One payload for all crew tabs.
5. The "recently changed" marker cookie (signed, up to 10 copies' new state, overlaid until the snapshot is newer;
   0 reads).
6. `after()` for Health and background retries.
7. ~~A shared-cache spike at G3~~: closed, no shared cache in v1 (DEV-G2-10).
8. The firewall rule (runbook step 10).
9. CR-05 routes (`adapter-interface.md` section 7, items 3 to 7):
   - `POST /api/return/photo` with a sealed photo token;
   - `POST /api/return` taking the token;
   - `GET /api/photo/<sealed ref>`;
   - `GET /img/cover/<qr_id>`;
   - shrinking the photo on the phone;
   - new settings `DRIVE_FOLDER_ID`, `PHOTO_MAX_BYTES` and `PHOTO_RETENTION_DAYS`.

**QA lead:** see `adapter-interface.md` sections 5 and 6:
1. The contract tests CT-01 to CT-39 and DT-01 to DT-14, and the live checks CT-L1 to CT-L6 and DT-L1 to DT-L5 at
   G6.
2. New fixtures: F-two-open-loans, F-hand-typed, F-unstamped, F-schema-v2, F-erased-phone, F-apostrophe and
   F-loanid-dup.

**UI/UX designer:** states needed:
1. "The app is paused. Please use the paper sheet."
2. "Just borrowed by someone else" arriving after "Saving…".
3. Crew row "2 open loans, needs a fix".
4. "(removed)" for an erased member, and "Name not on record · •••• 4567" for a loan with no Members row, both with
   no WhatsApp button for "(removed)" (US-CRW-02 AC8).
5. An IC Setup check page with a "Mark as v1" button.
6. The loan_id on the Borrowed screen in its stored form `L-023147`; spacing it for reading is fine.
7. CR-05: a "Returns are paused" state when the photo folder is unreachable (15.8), and IC tools **Photo check**
   (orphans, missing photos, clean-up, 15.5). The photo states in `screens.md` / `microcopy.md` (10:32) already fit
   15.4 and 15.6.

**Business analyst (CR-05 / CR-06 story update):**
1. Every return needs a photo, saved before the return (`photo_url`, `photo_file_id`).
2. `no_scale` replaces `not_weighed` for new returns.
3. Optional `Games.cover_url` with a placeholder.
4. Crew see photos only signed in.
5. Orphan photo check (IC).
6. Retention parked (90 days proposed).

---

## 14. Reconciliation with the stories

Re-checked against **`user-stories.md` v1.1 (Gate 1 rework, saved 25 Oct 02:37, 68 stories)** and the lead's
rulings.
- Every story ID this spec and `adapter-interface.md` cite exists in v1.1.
- v1.1 keeps the AC numbers stable.

**What changed in v1.1, and what this spec did:**

| v1.1 item | This spec |
|---|---|
| BR-04 three end states (Complete, Untouched, Voided); US-ONB-03 AC5 keeps a new member's row on Voided | Matches 6.8. Unverified is the transient state before the read-back |
| BR-05 request keys; BR-26 open loan and counted rows; BR-25 `out` mirror; BR-27 timestamps | Match K-05 to K-07, 3.1 and 3.7 |
| BR-18 no loan_id rewriting; US-BOR-09 AC9 one write per Borrow, plus at most one to void | Renumbering removed. loan_id = running number + 2 random digits, detect-only (6.10) |
| US-RET-05 AC6 "Couldn't check it" → `card_not_checked` (BA request) | **Confirmed.** Added to 3.5, the template, the runbook and the adapter types |
| US-CRW-04 AC1 reason table | Matches 3.5 (latest counted Returns row) |
| US-NFR-14 Health: dropped on failure, "saves" defined, no row for idle periods | 9.1 aligned |
| US-NFR-05 profile, AC2, AC5 (20 saves a minute), AC6, AC10, AC11 | Section 10 recomputed. The "recently changed" marker now costs 0 reads |
| US-NFR-09 AC6, AC7, AC9, AC10, AC11 (sorting, protections, headers, values as left, schema label) | 2.2 (no saves unless the label matches a supported version), 2.3, 3.8 (header protection: owner + service account) |
| US-NFR-07 AC6, US-CRW-02 AC8 erasure "(removed)" | 3.3, runbook step 15 |

**New stories that need nothing new from the Sheet:**
- US-BOR-15 and US-RET-11: scanning several in a row, and returning the next quickly.
- US-NFR-15: cookies.
- US-NFR-16: secrets and test hooks. Its rule that the app refuses `TEST_HOOKS` with `ADAPTER=google` is in
  `adapter-interface.md` H-01.

**25 Oct (v0.3): product owner decisions and the developer's G2 review**

| Item | This spec |
|---|---|
| PO-02 / CR-05: weigh **and** photo; "The scale isn't here" → `no_scale` | 3.5 (`no_scale`; `not_weighed` history only), photo columns N–O, section 15 |
| PO-03: shared drive, `photo_url` + file id, service account as Content manager, no faces, retention parked | Section 15, runbook step 7a |
| PO-04 / CR-06: optional `cover_url`, placeholder | 3.2 column K, 15.7 |
| DEV-G2-01, 05, 06, 07, 08, 09, 10, 16, 17 | K-12, 6.1, 6.2, 7, 9.1, 10.4, 2.1, and A8 / A22. Co-signed in `adapter-interface.md` v1.0 |

The BA hasn't yet published the CR-05 / CR-06 story changes. The IDs cited here are unchanged from v1.1.

Changelog:
- v0.1 (24 Oct 2026) first draft for G2.
- v0.2 (25 Oct 2026) reconciled with stories v1.1: `card_not_checked`, suffix-safe loan_id without renumbering,
  strict schema label, Health drop rule, marker cookie with 0 reads, header protection, recomputed peak.
- v0.3 (25 Oct 2026), reconciled with stories v1.3:
  - CR-05 / CR-06: Drive photos and covers (section 15), new columns, Health photo counters, `no_scale`;
  - the developer's G2 changes (clock stamping, existing-member update, no shared cache, 15 s background budget,
    optional crew reads, `readIcStatus`, setting names).
- v0.4 (25 Oct 2026), G3 freeze:
  - DEV A1 (L-07 `photo_failed` fallback), A2 (keep Orientation + colour profile, with device fields zeroed),
    A3 (Health de-dupe);
  - no server resizing;
  - L-05 to L-07 folded in;
  - interface frozen as `adapter-interface.md` v1.1.
- v0.5 (25 Oct 2026), build (`build-notes.md`):
  - 2.2: Mark as vN replaces an older label in one atomic write; never labels down; two labels = none;
  - 5: A11 reads no Members rows and not the Loans phone column; A22 reads header rows and named columns only
    (both: one more read when a column moved, or on an instance's first read);
  - 6.2 step 6: the read-back reads whole tabs (still one call), and step 7's "put back the moved copy's status"
    is built for Confirm and Return (also a Loans row moved under a Return);
  - 8.2: three retries for reads and writes alike (the build; the 4th read retry is dropped);
  - 8.3: a Google 400 refreshes the tab list and retries a read once, or redoes the whole action once; a token
    refused at Google's token endpoint is an auth problem, never a layout one;
  - 8.3 (DEF-05): a write with no answer (timeout, dropped connection) is never re-sent, because it can still land
    later; single flight per request_id on each instance; a late copy is voided; reads count only the top-most row
    per request_id and copy (Loans) or per request_id (Returns), and report `duplicate_request_id` until voided;
  - A15: paper loans recorded in IC tools get a core-made request_id; a voided attempt no longer counts as an
    owner of its loan_id (so a lost paper race, which shares the L-P number, is not a duplicate);
  - H-09: every Sheets and Drive call is audited with the request's trace id (`currentTraceId()`).
- v0.5, G4 additions (26 Oct 2026; the developer's code review INT-R1 to INT-R12, `build-notes.md` 1.6):
  - 8.3 (DEF-05): a slow write's real answer is listened for 25 s (was 60 s). The core can be asked to finish its
    late-copy clean-up within a limit (`settleBackground`), which the app's `after()` awaits on Vercel;
  - 6 (Return, DEF-07): `expectLoanId` (adapter v1.2, additive). A Return page opened for one loan never closes
    another, checked in the core's own fresh read: no extra read per return;
  - 6.10: a repeated loan_id is now told apart by request_id **plus** phone and borrowed_at (voided rows excluded);
  - 15.10: Drive calls per photo are 2 on a warm instance (the request_id and month-folder look-ups share one list),
    3 on a cold one, 5 on a cold instance's first photo of a month;
  - 15.6 (P-08): opening a photo answers "gone" only for a deleted, trashed or non-image file. A Drive outage,
    timeout or rate limit is an error ("can't be shown right now", Retry);
  - logs (architecture §18): the one save line carries `action`, `calls` and `retries`; Drive ids appear only as a short tag.
- v0.6 (26 Oct 2026), **CR-09** (PO-07, G-01…G-09): photos in the Helpdesk Gmail's Drive via OAuth (`drive.file`),
  Sheets stay on the service account; settings, status, errors, covers and live checks in 15.0;
  `cr09-gmail-photos.md` (verified Google facts and design).
- v0.6.1 (27 Oct 2026), CR-09 follow-up for US-IC-01 AC6 (DEV's request): the cached photo status follows every Drive
  answer (section 7, 15.0 row 15.3); the mock reads `DRIVE_ROOT_FOLDER_ID` too, so `DRIVE_FOLDER_ID` is read nowhere.

---

## 15. Return photos and cover pictures (CR-05, CR-06)

### 15.0 CR-09 (26 Oct): photos in the Helpdesk Gmail's Drive. **This supersedes the shared-drive text below.**

The PO's CR-09 (PO-07, rulings G-01 to G-09) moves the photos from a Workspace shared drive to the 15 GB Drive of a
dedicated free **Helpdesk Gmail** account. Design and the Google facts it rests on (checked 26 Oct):
`cr09-gmail-photos.md`. What changes in this section:

| Part | Was (PO-03) | Now (CR-09) |
|---|---|---|
| 15.2 Where | Shared drive `BGQR photos` → `Return photos` (`DRIVE_FOLDER_ID`) → months; `Covers` folder | The Helpdesk Gmail's **My Drive** → the app's own folder **`BGQR photos`** (`DRIVE_ROOT_FOLDER_ID`, made by `npm run drive:connect`; `BGQR photos (staging)` for Preview) → months, made by the app. No covers folder (G-08). Files belong to the Helpdesk Gmail; the IC deletes by hand there (G-05) |
| 15.3 Access | The service account, `drive` scope, membership of the shared drive | **OAuth as the Helpdesk Gmail user**, scope **`drive.file` only** (non-sensitive; the app sees only what it made). Refresh token from a one-time consent (Desktop client, loopback redirect, PKCE). App published **In production** (Testing tokens die in 7 days). Sheets keep the service account (G-02); the service account's token is never used for Drive |
| 15.3 Start-up / Setup check | `files.get(DRIVE_FOLDER_ID)`: `driveId`, `canAddChildren` | `files.get(DRIVE_ROOT_FOLDER_ID, id,name,mimeType,trashed,capabilities)` + `about.get(user(emailAddress), storageQuota)` → `PhotoStoreStatus` with `connection` (connected / disconnected / not_configured), `account`, `storage` (used, limit, Drive, trash) and problems `disconnected`, `storage_full`, `not_found`, `no_permission`. The cached status (≤ 10 min) also follows every Drive answer: a refused upload turns it disconnected and the next stored photo turns it connected (US-IC-01 AC6, 27 Oct) |
| 15.4 Saving | Shared-drive parameters on every call | Same steps, request_id idempotency (P-03) and naming; **no shared-drive parameters**. Calls per upload: **2** (list + create), **4** the first time in a month; 1 when a retry finds the photo |
| 15.6 Viewing | Unchanged: crew and IC see photos only through the app (sealed refs). `photo_url` opens only for the Helpdesk Gmail itself |
| 15.7 Covers | Drive links (members-only) or public https | **Public https image URLs only** (G-08): `drive.file` can't read a cover a person uploaded. A Drive link is a `bad_cover_url` warning (detail `drive_link`) and shows the placeholder |
| 15.8 Errors | 403 storageQuotaExceeded = not a shared drive | 401, or `invalid_grant` at token refresh, = **`drive_disconnected`** at once (no retries; remembered 60 s so the next uploads fail fast too); the L-07 fallback covers members; IC home red banner (G-06); counted in Health `photos_failed`. 403 storageQuotaExceeded = **the 15 GB is full** (`storage`) |
| 15.10 Quota | Shared drive limits | The account's **15 GB is shared with its Gmail and Photos**; ≈ 400 KB a photo ≈ 2 GB a year at 100 returns a week. Storage watch: runbook 7c |
| Settings | `DRIVE_FOLDER_ID` | `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`, `DRIVE_ROOT_FOLDER_ID` (G-03) |
| Live checks | DT-L1–L5 on a shared drive | DT-L1 (create, month folder, list, download), DT-L2 (storage readable), DT-L4 (signed-out link refused), DT-L5 (connection + the app's own folder); runbook 11a |

The Sheet's data contract (columns `photo_url`, `photo_file_id`) is **unchanged**, so the template is unchanged.

### 15.1 What the product owner decided (25 Oct, `lead-rulings-G1.md`)

| # | Decision | What it means for the data |
|---|---|---|
| PO-02 | **Every return needs a photo.**<br/>• Weight games: type the reading **and** photograph the closed box on the scale, showing the number.<br/>• No scale: "The scale isn't here" + a photo of the box alone → flagged `no_scale`.<br/>• Layout-card games: a photo of the pieces on the card + All here / Something's missing. UX keeps "Couldn't check it" → `card_not_checked`.<br/>The return counts once the photo is saved. The target weight stays hidden | A photo is saved **before** the return; the Returns row carries its link and ID |
| PO-03 | Photos are stored in a church-owned **Google Drive shared drive**. Returns stores `photo_url` + the file ID. The service account is a **Content manager**. No faces. Retention is parked (proposal: delete after 90 days) | Sections 15.2 to 15.9 |
| PO-04 | Optional `Games.cover_url`; a generated placeholder when blank | Section 15.7 |

Stories v1.3 (BA, 25 Oct 10:35) carry this as BR-28, **US-RET-12** (take the photo), **US-NFR-17** (photo storage and
privacy), US-RET-09 AC10–AC11, US-CRW-04 AC12, US-CRW-07 AC6 and US-BOR-01 AC10–12. This section is checked against
them (15.13).

### 15.2 Where photos live

| Thing | Setting |
|---|---|
| Shared drive | **`BGQR photos`**, owned by the church Workspace and **used for nothing else**. The service account belongs to this drive only, so it can reach nothing else in Drive (15.3) |
| Members | Service account: **Content manager** (PO-03), although the app only ever **adds** files (NFR-17 AC6). *Option for the PO / maintainer:* the **Contributor** role (add and edit only) would enforce "never deletes" by permission as well; it needs a G6 check that Contributor can create the month folders. Maintainer and IC: **Manager**. Crew and weekday staff: **not members**; they see photos through the app (15.6) |
| Folders | **`Return photos`** (its ID = `DRIVE_FOLDER_ID`), with month folders `2026-11`, `2026-12`, … made by the app. **`Covers`** for the IC's cover images (15.7) |
| Sharing | No link sharing, ever. The app never creates permissions (P-01). External access only as far as adding the service account needs (runbook step 7a) |
| Why a shared drive | A service account has **no Drive storage of its own**. Uploading into an ordinary My Drive folder fails with 403 `storageQuotaExceeded` ("Service Accounts do not have storage quota"). Files in a shared drive belong to the drive and use the church's pooled storage |
| Size | About 500 KB × ~100 returns a week ≈ 50 MB a week, ≈ 2.6 GB a year (≈ 0.65 GB with 90-day retention). A shared drive holds up to 500,000 items, trash included; uploads are capped at 750 GB per user per day |

Example:

```text
BGQR photos (shared drive)
├── Return photos            ← DRIVE_FOLDER_ID
│   ├── 2026-11
│   │   ├── 2026-11-07_BG-012-B_L-023147_r-k3x9qa2m7v4bwz8d5cpe.jpg
│   │   └── 2026-11-07_BG-007-A_L-023203_r-a7m2c9xq4tz6pw3kbe5n.jpg
│   └── 2026-12
└── Covers                   ← the IC's cover images (15.7)
```

### 15.3 Access: scope, tokens and the start-up check

- **One service account, two tokens.** The same `GOOGLE_SA_EMAIL` / `GOOGLE_SA_KEY` give:
  - a token with `…/auth/spreadsheets`, used only by the Sheets transport;
  - a token with `…/auth/drive`, used only by the Drive transport.

  Neither token is used for the other's calls. No domain-wide delegation, and no consent screen (service accounts
  don't need one).
- **Why `drive` and not `drive.file`.** `drive.file` is narrower: it covers only files the app created or opened.
  A service account can't "open" the folder the maintainer created, and uploading into such a folder is reported
  to fail. So v1 uses `drive`, and limits what it can reach by **membership**: the service account belongs only to
  the dedicated `BGQR photos` drive, and apart from the Sheet nothing else is shared with it.
  - The G6 live check DT-L2 tries `drive.file` with app-created folders.
  - If every step passes, the app switches to `drive.file`. The app would then create `Return photos` itself on the
    first Setup check (runbook 7a variant).
- **Start-up and Setup check** (with the Sheets check, every 10 min):
  - one `files.get(DRIVE_FOLDER_ID, fields=id,name,mimeType,driveId,capabilities(canAddChildren,canTrashChildren))`
    (5 quota units);
  - the outcome is `PhotoStoreStatus`. No `driveId` → **not in a shared drive**. `canAddChildren` false → **no
    permission**. 404 → **not found**.
  - The Setup check shows it. Returns are paused when it fails (2.2).

### 15.4 Saving a photo: the photo goes first

```mermaid
sequenceDiagram
    autonumber
    participant P as Returner's phone
    participant A as App server
    participant D as Google Drive (shared drive)
    participant S as Google Sheet
    P->>P: Take the photo, shrink to about 400 KB (drops location data)
    P->>A: POST /api/return/photo (JPEG, request_id, code)
    A->>A: Check origin, limit, JPEG, size, strip EXIF, sha-256
    A->>D: files.list, find files with bgqr_rid = request_id
    alt same photo already saved (a retry)
        A-->>P: Photo token (reused)
    else not saved yet
        A->>D: files.create multipart into the month folder (name, appProperties)
        alt saved
            A-->>P: Photo token (file id, link, request_id, sealed)
        else 429 or 403 rate limit
            A->>D: back off and try again (same request_id)
        else timeout or server error
            A->>D: files.list by request_id, then create once more only if not found
        end
    end
    P->>A: POST /api/return (request_id, answers, photo token)
    A->>S: fresh read, one batchUpdate (Returns row with photo_url and photo_file_id), read-back
    A-->>P: Returned (with the photo thumbnail)
```

1. **On the phone:**
   - The Return screen opens with its `request_id` (BR-05).
   - The returner takes the photo with `<input type="file" accept="image/*" capture="environment">`, or chooses one
     (`return.photo.choose`).
   - The phone shrinks it on a canvas: long edge 1600 px, JPEG quality 0.72, stepping down to 0.5 until it is
     about **400 KB** (Q-38). Re-encoding turns PNG, WebP and HEIC (where the browser can decode it) into JPEG, and
     drops the EXIF data, including location (`return.photo.preparing`).
   - If it still can't get under `PHOTO_MAX_BYTES` → `return.photo.too_large`.
2. **Straight away**, while the returner answers the other steps, the phone sends `POST /api/return/photo`: the JPEG
   as the body, plus the `request_id` and the code. If Return game is tapped before it finishes, the saving
   component shows `save.uploading`, and the 15 s clock starts only once the photo has arrived (UX).
3. **On the server:**
   - Origin check, and the per-browser save limit (BR-24).
   - P-02: magic numbers checked; up to `PHOTO_MAX_BYTES`; metadata stripped (JPEG APP1/APP13, PNG text and EXIF
     chunks, WebP EXIF/XMP, NFR-17 AC3); SHA-256 taken.
   - Then `PhotoStore.savePhoto`:
     1. `files.list` with `q = appProperties has { key='bgqr_rid' and value='<request_id>' } and trashed = false`
        (`corpora=drive`, `driveId`, `includeItemsFromAllDrives=true`, `supportsAllDrives=true`). The same
        `bgqr_sha` found → **reuse** it, no upload.
     2. Month folder: the cached ID, or `files.list` for the folder with `bgqr_month = 2026-11`, created if missing.
        If two exist, the oldest wins.
     3. `files.create` with `uploadType=multipart` (metadata + bytes in one request; Google's multipart upload is
        for files ≤ 5 MB):
        - `name`, `parents: [month folder]`, `mimeType: image/jpeg`;
        - `appProperties {bgqr_v: '1', bgqr_rid, bgqr_qr, bgqr_loan, bgqr_sha}`;
        - `description: 'BGQR return photo'`;
        - `fields = id,name,size,md5Checksum,webViewLink,createdTime`.
     4. Check Drive's `md5Checksum` against our own (P-06).
   - It answers a **sealed photo token** (`fileId`, `url`, `requestId`, `qrId`; DEV's AEAD cookie crypto). The phone
     never gets the raw Drive link.
4. **`POST /api/return`** carries the `request_id` and the token.
   - The server unseals it and checks that `requestId` and `qrId` match the return.
   - Then `commitReturn({…, photo})`: `photo_url` and `photo_file_id` are written in the **same single
     batchUpdate** as the rest of the return (6.4, C-26).
5. **Without scripts** (DEV-G2-04 no-JS contract):
   - The Return form is `multipart/form-data` with the file input. The server takes the photo as it is, then runs
     `savePhoto` (`path: 'form'`) and `commitReturn` in the same request:
     - JPEG, PNG or WebP, ≤ 4 MB, metadata stripped by P-02;
     - **HEIC/HEIF can't be cleaned on the server**, so it is refused (`heic_without_scripts`), with L-06's copy "This
       photo type can't be used — tap Take a photo and try again." This is rare, because iPhones send JPEG to web
       forms by default.
   - A photo over Vercel's **4.5 MB** request-body limit is refused by the platform (413) and shows
     `return.photo.too_large`.
   - Without scripts, the phone can't shrink the photo, so this path works only for photos the phone's camera
     already makes small enough. **DEV and UX: add this to the no-JS contract.**

**File name:** `YYYY-MM-DD_<qr_id>_<loan_id>_<request_id>.jpg` (`.png` / `.webp` on the form path). Allowed by **L-06**, and the BA rewords US-NFR-17 AC2. Never names or phone
numbers.

**Metadata strip (P-02, with DEV's A2 and INT's C-A2):** the server keeps the JPEG **Orientation**, as a fresh one-tag
EXIF so form-path photos aren't stored sideways, and the colour profile, with its device and creator fields zeroed.
Everything else goes, including GPS, make, model, serial and time. The scripted path's canvas JPEGs carry neither.
- The date is the SG date of the save (`now()`, called once).
- The `loan_id` comes from the catalogue snapshot, or `L-none`. The name is for people only; the Sheet holds the
  truth.
- A retake under the same request gets `-2`, `-3`.
- **Month folder:** `YYYY-MM` (SG).

**Not chosen for v1: the phone uploading straight to Drive** through a resumable session that the server opens.
- It would avoid Vercel's body limit, and it resumes on flaky Wi-Fi (Google's resumable sessions last a week).
- But the phone would hold an upload capability, the browser's security policy would have to allow Google's upload
  host, and the server couldn't check the image before it lands.
- It is the v2 lever if pilot uploads fail on church Wi-Fi.

### 15.5 Idempotency, orphans and partial failures

| Situation | What happens |
|---|---|
| Double tap, or a retry of the upload with the same photo | The lookup by `bgqr_rid` finds the same `bgqr_sha` → `reused`, no second file (DT-02) |
| The upload's answer is lost (file made) | The retry's lookup finds it → reused (DT-03) |
| Retake before Return game | A second file `…-2.jpg`. The return references the token it sends (the latest); the first file becomes an orphan |
| Two uploads of one request at the same instant | Both lookups may miss, so two files can exist. The return references one; the other is an orphan (DT-04) |
| The photo is saved, but the Sheet write fails, or the person gives up | The phone keeps the `request_id` and the token. Check again, or Return game again, reuses the token (no re-upload). If it is abandoned, the file is an orphan |
| The return lost the race (`already_returned`) | Its Returns row is voided but kept, with its photo columns. The photo **stays in the drive under its request_id**. Because no *counted* row links it, Photo check lists it as `voided_return`, for clean-up with the retention work (US-RET-09 AC11, NFR-17 AC9) |
| Drive can't be reached | `save.upload_failed` ("The photo didn't send. Your answers are kept.") → **Send again**, same request_id. **Nothing is written to the Sheet** |

**Orphan** = a file under `DRIVE_FOLDER_ID`, older than 24 h, that **no counted Returns row** links (by
`bgqr_rid` or file ID):
- `no_return`: no row at all;
- `voided_return`: only a voided duplicate.

**IC tools → Photo check** (IC PIN):
- reads Returns (`readReportData`) and the month folders' files (`files.list`, paged);
- lists:
  - **orphans**;
  - **missing photos**: Returns rows whose file is gone or trashed.
- **The app never deletes a photo** (NFR-17 AC6, P-11). The IC deletes orphans by hand in Drive, using the file
  names the check shows (runbook 16b), or leaves them for the retention work (15.9). A photo the IC deletes (for
  example one with a face in it, NFR-17 AC7) then shows as "Photo not available" in the app.

### 15.6 How crew and the IC see photos

- Page data for crew (Needs check, returns box) and for IC reports carries an **opaque sealed photo ref** per
  return. Never the Drive file ID or link (DEV-G2-18).
- **`GET /api/photo/<sealed ref>`:**
  - needs a crew or IC session; otherwise 404 with no hint;
  - unseals the ref, then `PhotoStore.openPhoto(fileId)`, then streams the image (1 Drive download, 200 units);
  - headers: `Content-Type: image/jpeg`, `Content-Disposition: inline`, `X-Content-Type-Options: nosniff`,
    `Referrer-Policy: no-referrer`, `Cache-Control: private, max-age=86400, immutable` (a file ID's content never
    changes; private keeps it off Vercel's shared CDN);
  - **no public link is ever made.**
- **Deleted photo:** `openPhoto` answers `not_found` → "Photo not available"; "Checked, all there" still works
  (CRW-04 AC12, NFR-17 AC7).
- **Thumbnails:** the 72 × 54 thumbnail is the same image, shown small and loaded only when it comes into view.
  There is no separate thumbnail file in v1. Needs check lists a handful of copies, at about 400 KB each. If crew
  screens feel slow in the pilot, the lever is a phone-made thumbnail saved as a second file (a CR).
- **In the Sheet:** the IC and the maintainer, as members of the shared drive, can open `photo_url` (Drive's
  viewer). Anyone else gets "You need access".

### 15.7 Cover pictures (CR-06, PO-04)

- **How the IC adds a cover:**
  1. **Preferred:** put a JPEG, PNG or WebP image (about 400 × 400 px, ≤ 200 KB, at most 1 MB) in the shared drive's
     **`Covers`** folder. Then **Copy link**, and paste the link into `cover_url`. The app reads it with the service
     account; no sharing change is needed.
  2. Or any `https://` image address the church may use. The app fetches it **on the server** (P-09 guard), so
     members' phones never contact another site (NFR-07 AC4).
- **Served at** `/img/cover/<qr_id>?v=<first 8 hex of sha-256(cover_url)>` through `PhotoStore.openCover`, with
  `Cache-Control: public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400`. Covers aren't personal.
  - Vercel's CDN keeps the image, so Drive is asked only on a cache miss.
  - A changed `cover_url` changes `v`, so the new cover shows as soon as the catalogue has it (≤ 30 s).
- **Placeholder:** blank, unusable, blocked, failing, or not loaded **within 3 s** (BOR-01 AC10) → the generated
  placeholder (zone colour + title initial + meeple, UX). The cover route also gives up after 3 s, and then answers
  the same placeholder as an SVG, cached 60 s (`architecture.md` §22.5). Pages never wait for a cover (NFR-01 AC3).
- **No server-side resizing** (DEV, accepted at G3):
  - covers are served **as supplied**, so the IC uploads them at about **400 × 400 px, ≤ 200 KB**;
  - up to 1 MB is served; anything bigger is `rejected` → placeholder, and Check covers lists it;
  - CSS fits the image to each frame.
- **Catalogue check:**
  - `bad_cover_url` (warning) for a value that is neither a Drive file link nor an `https` address;
  - an IC-tools **Check covers** button runs `files.get` (5 units each) on Drive covers and lists the ones it can't
    read.

### 15.8 Errors (spec 8 rules apply; Drive specifics)

| Drive answer | Meaning | Retry | What people see |
|---|---|---|---|
| 200 | Done | — | — |
| Any failure that stops the photo from being saved | — | — | Counted as a **failed save** in Health (`saves_failed` + `photos_failed`, NFR-17 AC10) |
| 429, or 403 "User rate limit exceeded" | Over a per-minute limit | Backoff as in 8.2 (each wait ≤ 4 s), within the 20 s photo budget | When the budget runs out: "The photo didn't send. Your answers are kept." + Send again |
| 403 `storageQuotaExceeded` | The folder isn't in a shared drive, or the shared drive is full | No | Returns paused; IC banner "Photo folder problem: not in a shared drive, or full" (runbook 7a) |
| 401, or 403 permission | Service account not a member, or a bad key | No | Returns paused; IC banner "The app can't use the photo folder: check membership (runbook 7a) or the key (step 12)" |
| 404 | Wrong `DRIVE_FOLDER_ID`, or the folder was deleted | No | Returns paused; IC banner with the setting name |
| 500, 502, 503, 504, timeout or network on `files.create` | **May have been saved** | Look up by request_id; create once more only if not found | Usually nothing; otherwise "The photo didn't send" + Send again (no duplicate, thanks to the lookup) |
| Error while viewing a photo or cover | — | The crew's Retry | `check.photo.failed`; the cover falls back to the placeholder |

**Time limits:** 10 s per Drive call; 20 s per photo save, retries included. The photo route's `maxDuration` is 30 s
(DEV-G2-08).

**Availability: the L-07 fallback** (lead ruling, built on default, **PO to confirm before G6**; gate action 5):
- After **two failed uploads seen by the server** for that request_id (counted in the signed `bg_ret` cookie;
  refusals don't count), the returner may tap **"Return without a photo"**.
- The return counts (BR-17), saved as flagged `photo_failed` (or the check's own flag) with blank photo columns.
  Crew see "No photo" (C-26, CT-40).
- `PHOTO_FALLBACK=false` turns it off: the returner keeps Send again, then the paper sheet.

### 15.9 Retention (parked; a proposal for the privacy sign-off, G7)

- **Proposal:** delete return photos **90 days** after the return (PO-03 default).
- **Mechanism (not built in v1).** Deleting photos from the app needs **a CR to US-NFR-17 AC6** ("the app only adds
  photo files"), decided with the privacy sign-off. It would then turn on with `PHOTO_RETENTION_DAYS`.
  1. At the monthly review, the IC opens **Photo check → Clean up photos older than 90 days**.
  2. The app lists files with `createdTime` < now − 90 days, month folder by month folder, and moves them to the
     shared drive's trash, together with `voided_return` / `no_return` orphans (NFR-17 AC9). Google empties trash
     after 30 days.
  3. Returns rows keep `photo_url` and `photo_file_id` as history. The viewer shows "Photo deleted (older than 90
     days)".
  4. Later option: a daily Vercel cron (Hobby allows one run a day) calling a protected route.
- Until then, no photo is deleted automatically. The IC may delete one by hand (NFR-17 AC7).

### 15.10 Quotas and calls (Drive)

**Drive quota** is separate from the Sheets quota. Checked on Google's Drive limits page, 25 Oct 2026:
- 1,000,000 quota units a minute per project, and **325,000 per user** (the service account);
- per method: `files.get` 5 units, `files.list` 100, `files.update` 50, a download 200. `files.create` isn't listed;
  this budget assumes ≤ 100;
- 750 GB of uploads a day;
- over the limit → 403 "User rate limit exceeded", or 429; truncated exponential backoff.

| Action | Drive calls | ≈ Units |
|---|---|---|
| Save a photo (normal) | `files.list` + `files.create` = 2 | 200 |
| … the first photo of a month on an instance | + folder lookup (+ create) | +100–200 |
| … a retry that finds the photo (reused) | 1 | 100 |
| Crew or IC opens a photo | 1 download | 200 |
| A cover (CDN miss only) | 1 download | 200 |
| Start-up / every 10 min | 1 `files.get` | 5 |
| IC Photo check | 1 `files.list` per 1,000 files per month folder | 100 each |

- **Peak** (scenario A in section 10: 8 returns in the worst minute, plus crew opening about 6 photos): ≈ 23 Drive
  calls ≈ 3,000 units a minute. That is under **1%** of the per-user limit.
- **The Sheets budget in section 10 is unchanged.**
- **Vercel:**
  - request bodies ≤ 4.5 MB (photos ≤ 1 MB on the scripted path);
  - about 1 MB of transfer per return (in, then out to Drive);
  - crew views add about 0.5 GB a month at pilot volumes, inside Hobby's allowance.

### 15.11 Mock and tests

- **`MockDriveStore`** per test namespace, as in `adapter-interface.md` 6.2:
  - files and folders, with shared-drive and membership switches (to fake a My Drive folder or a missing member);
  - a query engine for exactly the queries the core sends;
  - latency, including per-KB time;
  - a quota-units simulator;
  - faults, including "saved, answer lost", `storageQuotaExceeded` and permission errors;
  - the barrier `photo.afterLookup`;
  - a call audit.
- **Contract tests** DT-01 to DT-14 (`adapter-interface.md` 5.2); **live checks** DT-L1 to DT-L5 at G6; e2e through
  hook H-22.

### 15.12 Data contract changes

- **Games K `cover_url`.** Returns N `photo_url`, O `photo_file_id`. Health N `photos_ok`, O `photos_failed`,
  P `drive_calls`.
- **`flag_reason`** gains `no_scale`; `not_weighed` becomes a history value.
- **The schema version stays 1.** No live Sheet exists yet, so the CR-05 / CR-06 columns are part of the v1 baseline,
  and `sheet-template.xlsx` has been regenerated. Once a live Sheet exists, further changes follow section 12.

### 15.13 Reconciliation with stories v1.3

| v1.3 item | This spec |
|---|---|
| BR-28; RET-09 AC10: Returns row written only after the photo is stored | 15.4 (the photo goes first; one batchUpdate carries the photo columns) |
| RET-12 AC4–AC5: JPEG, PNG, WebP, HEIC; shrink to 1600 px / ≈400 KB with scripts; up to 4 MB as is without scripts; metadata removed | 15.4, P-02. **HEIC without scripts is refused** (it can't be cleaned on the server): a message is needed (BA/UX) |
| RET-12 AC9; RET-09 AC5: one photo per request_id | 15.5, P-03 |
| RET-09 AC11, NFR-17 AC9: an unlinked photo stays under its request_id for later clean-up | 15.5 (`voided_return`, `no_return`) |
| NFR-17 AC2: file named by qr_id and request_id only | Date and loan_id added: **BA asked to reword** (15.4) |
| NFR-17 AC3: no location or device details | P-02 strips metadata for every format |
| NFR-17 AC4–AC5, CRW-04 AC12: members never see others' photos; crew/IC only through the app; Drive link for members only | 15.6 |
| NFR-17 AC6–AC7: the app only adds files; the IC may delete by hand → "Photo not available" | P-11, 15.5, 15.6; no delete method anywhere |
| NFR-17 AC8: retention parked (90 days) | 15.9 (needs a CR to AC6 when approved) |
| NFR-17 AC10: drive unreachable → not saved, counted as a failed save | 15.8, 9.1 |
| NFR-17 AC11: runbook and a G6 test photo | Runbook steps 7a, 11.5; DT-L1 |
| BOR-01 AC10: placeholder if the cover doesn't load within 3 s | 15.7 |
| `flag_reason` list (no `not_weighed`) | 3.5, template, runbook 8c |
| Lead L-05 (Q-38 to Q-40), L-06 (file names, `no_scale` wording, HEIC copy), L-07 (fallback) | 15.4, 15.7, 15.8; `photo_failed` added to 3.5, the template and runbook 8c |
| DEV A1–A3 and "no server resizing" (G3) | `adapter-interface.md` v1.1 (frozen): C-26, P-02, P-12, C-19, CT-40, DT-15, DT-16; 9.1; 15.7 |
