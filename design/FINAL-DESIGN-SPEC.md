# Board Game Library — final design spec (product owner: lead/PM)

## 0a. ADDED BACK — 27 Nov, 2 pm, product owner. Overrides section 0 where they differ.
**Product owner's words:** "add back find game and videos. In app scanner." and asked how returning by scanning works.

1. **In-app scanner** (`scan`): back, reached from a bottom tab bar with three items: My games · [Scan] (raised
   yellow centre) · Find. Scanning gives the same result as the phone camera:
   - copy free → `quick` (borrow);
   - copy on loan to me → `return`;
   - copy on loan to someone else → `someone`: "Out with J.H." + "Return it for them" (→ `return`, loan closed for
     them, both get a Telegram message) + "Not now".
2. **Every return starts with a scan.** The Return button on My games and the [Return now] button in Telegram open
   `scan` with the hint "Scan the sticker on Codenames"; scanning it goes to `return`. Arriving by phone camera
   (`open`) skips the scan because it already happened. Scanning proves the right copy is physically back.
3. **Find a game** (`find` → `results` → `spot`): search pill + mood tiles on `find`; 2-column cover grid with
   "Available · 2 of 3" badges on `results`; `spot` = where it is: cabinet drawing with the shelf highlighted and the
   big shelf code (Arcade's winning map, as a dark card in the light page), "2 of 3 available", and a "Scan it to
   borrow" button (→ `scan`).
4. **Two videos per game** (product owner, 29 Nov: "one is the hook, then when people borrow the game, a very clear
   very simple instructional"):
   - **Hook** (`video`, "See it in action"): a short trailer before borrowing, on `quick` and `spot`.
   - **How-to** (`howto`, "How to play"): a clear, simple teach after borrowing, on `borrowed` and the My games card.
   - Links live in data/games.csv: the 10 most-borrowed games have both (found in YouTube search, not yet watched);
     57 games have a how-to from the October content pack. Crew must watch and tick each video before members see it.
   - The prototype shows the real video title and a "Watch on YouTube" link; it never embeds or loads YouTube.
5. Admin board: games get players, minutes, mood tags, a hook link and a how-to link (each with "Watched and OK ✓"),
   and a **box photo** taken by the crew (front-on, plain background). Publisher cover links from the content pack
   (54 of 68) are kept as a fallback text field; the prototype never loads them.
6. **Loan length = end of day, no clock time.** Every "Back by 10 pm" becomes **"Back by end of day"** (chip text
   "End of day"). Telegram: "You borrowed Codenames · back by end of day" → at **10 pm** "🌙 Codenames is due back
   tonight" + [Return now] → if still out, a nudge the next morning ("⚠️ Codenames is overdue 🙏") → "Returned ✅".
   Crew board: loans show "Due today" / "Overdue · 1 day"; the overdue rule starts the morning after.

Still out: Pip, assistant, AI check, Wi-Fi scale, multi-borrow, Me page, stock-take.

## 0. PHASE 1 (lean) — decided 27 Nov by the product owner. Overrides every section below.
Goal: the least build effort that still runs the library safely. Anything not listed under "Keep" is out of Phase 1.

**Product owner's words:** no Pip (no AI agent linked yet); return = photo of the weighing scale, submit, then type
the weight; strip every feature that is extra effort; keep the Telegram notification.

### Keep (member app, phone, inside HOGC One)
1. **One sticker does both.** Phone camera scans the QR → HOGC One opens the link → if the copy is free you borrow
   it; if it is on loan to you, you return it. No in-app scanner (camera inside a web view is extra effort and risk).
2. **Borrow:** `camera` → `open` → (`welcome` first time only: game + "I agree to the rules" tick) → `quick`
   (cover, "Available · 2 of 3", shelf code, "Back by 10 pm", one Borrow button) → `borrowed` (confetti, "Reminder on
   Telegram"). One game per scan; no bag / multi-borrow.
3. **Return (manual scale):** `return` (3 picture steps: box on the scale → snap the scale → type the number) →
   `photo` (camera frame over the scale display, shutter, Retake / Use photo) → `weight` (big number pad in grams,
   Submit) → server compares with the expected weight →
   - match → `returned` (✅ Thanks, "Put it back on shelf A2");
   - off → `retry` (🤔 "Weight looks off", "Count the pieces", "Snap & type again · 1 try left");
   - off twice → `crew` ("Crew will check", "Leave it at the Helpdesk").
   Members never see the expected weight, the difference or a gauge. They see the number on the scale itself (normal
   scale), and the photo lets crew check the typed number.
4. **My games = home** (`home`): my loans with "Back by 10 pm" + Return button; empty state shows "Scan a sticker to
   borrow" with a picture. No tab bar, no Find, no Me.
5. **Telegram reminders** (`telegram`: a Telegram chat mock from the library bot): "You borrowed Codenames · back by
   10 pm" → "⏰ 30 min left" with a [Return now] button that opens `return` → overdue nudge → "Returned ✅" / "Crew is
   checking". Telegram is the only reminder channel in Phase 1.

### Keep (admin board, desktop)
- `dash`: KPIs On loan · Overdue · To check · Missing; copies table with status chips (Active · Inactive · Missing +
  derived On loan · Overdue · To check), filters; "Lost & found · soon" tab stays as a label.
- `review`: one flagged return: member's scale photo, typed weight, expected weight, difference; buttons
  "All good" (closes it) / "Pieces missing" (copy → Missing, reason filled).
- `copy`: status change with reason (this is how a game is removed: set Inactive), expected weight, shelf, history
  of loans and returns (typed weight + photo thumb).
- `add`: one form (name, number of copies, shelf, expected weight typed from the Helpdesk scale) → print QR stickers
  (HOGC One link) → Active.

### Cut from Phase 1 (later, if the pilot needs it)
Pip mascot, level-ups and all Pip pictures · Ask Pip assistant · AI pieces check · connected Wi-Fi scale (ESP32 kit
parked) · Find a game, moods, results, shelf map · How-to-play videos · bag / multi-borrow · in-app scanner · Me
page · HOGC One push (Telegram instead) · stock-take screen · separate retire screen · parts lists and reference
photos.

### Look without Pip
Same tokens and type. Personality comes from the chunky yellow buttons, big simple drawings (box, scale, phone,
sticker), confetti on success and the brand banner. Empty and error states use simple icons or emoji, not a mascot.

Source of truth for the final cohesive prototype. Built from the team vote (8 voters, 17 screens), the team's
comments, and the IT meeting (HOGC One integration). Where this spec and the old mockups disagree, this spec wins.

## 1. What the vote told us
| Screen | Winner (points A/B/C) | What we take |
|---|---|---|
| Home | Shop (16/17/9) | B's layout: black brand banner, greeting card, big yellow Borrow tile, Return + Find tiles, my-loan strip, tab bar. Add Pip (A) in the greeting ("looks cute"). Label "Find a game" (comment) |
| Camera scan | Shop (9/14/10) | B's generic camera; the link pill now opens **HOGC One** |
| One-tap borrow | Play = Arcade (13/7/13) | A's layout (big cover + vertical fact tiles + one chunky Borrow) in B's system; status reads **"Available · 2 of 3"** (comment: "In" was unclear) |
| First time | Arcade (10/11/12) | C's "new player" welcome, but **no form**: name, CG and Telegram come from the HOGC One profile; CG is typed only if the profile has none (comments) |
| Scan (in app) | Shop (12/14/13) | B's scanner |
| Game page | Play (16/9/11) | A's fact tiles + ▶ How to play (opens the video sheet) |
| Bag | Play (14/10/12) | A's bag; title **"Ready to borrow"**; loaned games live in **"My games"** (comment) |
| Borrowed! | Play (15/10/14) | A's celebration (Pip jumps, confetti) + "🔔 Reminder on HOGC One" |
| Return | Play (16/11/12) | A's 1-2-3 picture steps with Pip |
| Weigh | Play (15/13/11) | A's scale animation. **Verdict only, no numbers** (product owner, 27 Nov, overrides the "Expected" comment so members can't game the check): the connected scale feeds the server; members see ✅ "All pieces there" or 🤔 "Something's missing" → "Try again · 1 try left" → "Crew will check". Only the admin board shows grams |
| Photo | Play (16/11/12) | A's camera frame + shutter |
| Returned | Play (16/9/14) | A's thank-you + **Pip levels up** (comment: avatar evolves with safe returns) |
| Find a game | Play = Shop (15/15/9) | B's search pill + A's six mood tiles on top, B's cover grid below |
| Matches | Shop (14/17/8) | B's 2-column cover grid with badges and chips |
| Where is it | Arcade (14/10/15) | C's cabinet map with the blinking slot + big shelf code, as a dark card inside the light page; **"2 of 3 available"** (comment) |
| Overall look | Shop (12/15/12) | B's visual system is the base |
| Easiest, no reading | Shop (12/17/10) | Keep B's clarity: ≤ 12 words per screen |
Totals: Play 235 · Shop 210 · Arcade 197. Crew leaned Play; youth leaned Shop.

## 2. Product decisions (PM)
1. **One visual system**: Shop's clean light UI is the base; Play supplies personality only in the moments that
   matter (Pip, chunky primary buttons, step pictures, celebrations); Arcade supplies the shelf map and the welcome.
2. **Lives inside HOGC One.** QR stickers carry an HOGC One link (IT/Henry defines the path). Sign-in, name, CG and
   Telegram ID come from HOGC One, so the phone-number form is gone. Reminders become **HOGC One push
   notifications** (Telegram as backup).
3. **Status words**: "Available", "Out · back tonight", "Missing" (not "In/Out").
4. **"My games"** replaces "Bag" in navigation (loans + due times); the pre-checkout list is "Ready to borrow".
5. **Pip levels up** after every 3 safe returns (Lv 1 egg-die → Lv 2 → Lv 3 crown). Encourages careful returns.
6. **Videos**: ▶ How to play opens a sheet with the embedded short YouTube video (placeholder in the mockup).
7. **Ask Pip (assistant)**: "Where is…", "Suggest a game", "Check my pieces (beta)". Location answers come from the
   shelf data. The AI pieces check is a **beta next to weighing**, not a replacement, until the pilot proves accuracy.
8. **Admin board** (web, desktop): Board games now; Lost & found shown as "coming soon". Copy statuses
   **Active · Inactive · Missing** (+ derived On loan, Overdue). Add-game and retire-game processes built in.

## 3. Visual system
- Tokens: ink `#111111`, yellow `#FFC72C` (primary), orange `#F26B1D`, red `#E2412E`, white surfaces on `#F5F5F3`,
  green `#1F8A4C` for Available/Match only. Contrast AA.
- Type: Anton (headlines, cover titles), Plus Jakarta Sans 400/600/800 (UI).
- Primary button: yellow, 56 px, chunky bottom edge (`box-shadow: 0 5px 0 #C99A0E`), press-down on tap.
- Cards: white, 16 px radius, soft shadow; badges as pills.
- Pip: A's mascot SVG, used in: greeting, steps, celebrations, assistant, level-up, worried on mismatch.
- Tab bar: Home · Find · [Scan raised yellow] · My games (badge) · Me.
- Embed mode (`?embed=1` or `window.name === 'embed'`), hash routing with `hashchange`, autoplay animations,
  reduced motion = end states, ≤ 12 words per screen, no external requests, one self-contained file.

## 4. Member app screens (hash ids)
`home` · `camera` · `open` (HOGC One opening the link: app splash → module, 1 s) · `quick` · `welcome` (first time)
· `scan` · `game` · `video` (sheet) · `bag` · `borrowed` · `mygames` · `return` · `weigh` · `photo` · `returned`
(+ level-up) · `find` · `results` · `spot` · `assistant` · `me` · `push` (lock-screen reminder notification mock)

Flows: camera → open → quick → borrowed (remembered) · camera → open → welcome → borrowed (first time) ·
home → scan → game → bag → borrowed (several) · home/My games → return → weigh → photo → returned ·
find → results → spot → scan · assistant answers "Where is Codenames?" → spot · push → return.

## 5. Admin board screens (desktop 1280, same tokens)
`dash` (KPIs: on loan, overdue, missing, active copies; table of copies with status chips, shelf, last borrower
initials only, filters; module switcher Board games | Lost & found · soon) · `copy` (one copy: status change with
reason, weight, reference photo, parts list, history timeline) · `add` (wizard: game details → copy & shelf →
weigh + reference photo + parts list → print QR with HOGC One link → Active) · `retire` (set Inactive with reason;
keeps history) · `stocktake` (weekly check: tick present copies; unticked → Missing).
