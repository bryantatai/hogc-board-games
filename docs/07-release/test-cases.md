# Test cases: HOGC Board Games (Telegram Mini App + bot)

How each case is covered:
**A** automated in the browser tests (`npm run e2e`, demo mode) · **U** automated unit or contract tests (`npm test`) ·
**M** manual on a real phone in Telegram (staging bot) · **S** check in the Google Sheet

Run **M** cases on at least one Android and one iPhone before each release, in Telegram light **and** dark theme,
once with the phone's font size set large. Turn on WebView inspection first (see "Debugging on a phone" at the end).

## 1. Opening the app

| ID | Case | Expected | Cover |
|---|---|---|---|
| OP-01 | Open from the bot's menu button | Home "Board game library" loads; My games and the Find tab show | A M |
| OP-02 | Scan a box sticker with the phone camera (outside Telegram) | Telegram opens the app on that game's page | M |
| OP-03 | Sticker code in lower case or with spaces | Same game opens (codes are not case-sensitive) | A U |
| OP-04 | Unknown or damaged sticker | "Unknown sticker" screen with Scan again | A |
| OP-05 | A QR code that is not ours (e.g. a website) | "Not our QR" message with Scan again | A |
| OP-06 | Open the link in a normal browser | Page offers "Open in Telegram" with the same game | A |
| OP-07 | Slow network at the Helpdesk | Loading skeleton, then content; no blank screen | A M |
| OP-08 | No network | Offline banner; it goes when back online | A M |
| OP-09 | Old Telegram version (6.0) | Works; newer extras are skipped | A |
| OP-10 | Bottom tab bar fully visible on small Android phones and with large font | Scan button and tabs never cut off; page scrolls | M |
| OP-11 | Dark theme, switching while the app is open | Colours follow Telegram live | A M |

## 2. First-time member

| ID | Case | Expected | Cover |
|---|---|---|---|
| FT-01 | First borrow ever | Welcome: name from Telegram, CG box, rules link, agree tick; Borrow disabled until CG and tick | A |
| FT-02 | CG suggestions | Typing shows known CG codes; any CG can still be typed | A |
| FT-03 | Invalid CG (empty, symbols only) | Message; cannot borrow | U A |
| FT-04 | Rules sheet | Opens, closes with ✕, Escape or tapping outside | A |
| FT-05 | Allow reminders popup | After the first borrow, Have fun! shows one line ("Telegram will ask to message you…"), then Telegram's "Allow messaging" opens; "Reminder on Telegram" shows when allowed | A M |
| FT-06 | Reminders declined | "Remind me on Telegram to return it" button shows; tapping asks again; if refused, hint to press Start in the bot | A M |
| FT-07 | Only Telegram id, first name and CG stored | Members tab has no username or phone | S U |

## 3. Borrowing

| ID | Case | Expected | Cover |
|---|---|---|---|
| BR-01 | Borrow a free game | Borrow opens "When will you bring it back?" with Tonight chosen; Borrow confirms; "Have fun!" | A M |
| BR-02 | Pick Tomorrow or a day up to 7 days ahead | Due date shows on "Have fun!" and in My games | A |
| BR-03 | Close the return-day popup (Back, outside, Escape) | Nothing borrowed | A |
| BR-04 | Day picker limits | Cannot pick a past day or more than 7 days (Settings `max_loan_days`) | U M |
| BR-05 | Borrow several games (bag) | "Add another game", scan the next; no limit unless Settings `max_games_per_borrow` holds a number | A |
| BR-06 | Remove a game from the bag | Removed; button text updates | A |
| BR-07 | Someone else takes it first | "Just taken"; nothing borrowed | A |
| BR-08 | One bag game taken meanwhile | The others are borrowed; the taken one is reported | A |
| BR-09 | Double-tap Borrow / tap again while saving | Only one loan (same request id) | U A |
| BR-10 | Save slow (> 4 s) | Progress, then "Still saving…", then the result | A |
| BR-11 | Connection drops mid-save | "Check again" re-sends the same request; no duplicate loan | A U |
| BR-12 | Copy that is Inactive, Missing or waiting for crew | Cannot be borrowed | U |
| BR-13 | Borrow message arrives on Telegram | Bot message within ~1 minute with the due day | M S |
| BR-14 | Loans row written | Loans tab: code, member, borrowed_at, due_on | S |

## 4. Finding a game

| ID | Case | Expected | Cover |
|---|---|---|---|
| FD-01 | Featured carousel | Daily mix, rolls on its own, dots jump; stays still with reduced motion | A |
| FD-02 | Moods and quick-pick rows | Counts match; tapping a mood lists its games | A |
| FD-03 | Search | "splen" finds Splendor; no results message for nonsense | A |
| FD-04 | Game page | Players, minutes, mood, shelf code, availability "x of y" | A |
| FD-05 | Out games | Show "Out" in Find | A |
| FD-06 | Back keeps place | Back from a game returns to the same list, search and scroll position | A |
| FD-07 | Covers | Crew box photo, else publisher cover, else generated cover; broken link keeps the generated one | A |
| FD-08 | See it in action (Short) | Portrait clip plays in the page, loops; "Not playing? Open in YouTube" works | A M |
| FD-09 | See it in action (normal video) | Landscape clip plays to the end | A M |
| FD-10 | Video hidden until crew ticked it | No player when `hook_ok` / `howto_ok` is unticked | U |
| FD-11 | How to play | Opens YouTube | A M |

## 5. Returning

| ID | Case | Expected | Cover |
|---|---|---|---|
| RT-01 | Return from My games | Asks to scan that box's sticker; wrong sticker says so | A M |
| RT-01a | Return screen, step 1 | Steps read weigh → type → photo. Only "I've weighed the game" is offered; it opens the number pad, and "Take photo" there opens the camera | A M |
| RT-02 | Take photo (in-app camera) | Viewfinder opens on Android and iPhone; shutter gives a photo to check | A M |
| RT-03 | Camera refused on a return | No gallery and no file picker: a message says to allow the camera or ask the crew, with "Try the camera again" | A M |
| RT-04 | Number pad | No leading zero, at most 5 digits, delete works | A |
| RT-05 | Right weight | "Thanks!", shelf shown; copy free again at once | A U |
| RT-06 | Weight off once | "Weight looks off", count the pieces, one more try | A U |
| RT-07 | Weight off twice | "Crew will check"; My games keeps it as "Crew checking" (no Return button) | A U |
| RT-08 | Expected weight never shown to members | Not in any member screen or API answer | U |
| RT-09 | Return for someone else | Scan their box, "Return it for them"; owner gets a Telegram message | A M |
| RT-10 | Back through the return | Photo → weight (number kept) → steps | A |
| RT-11 | Box with no weight yet (new game) | Goes to a crew check | U |
| RT-12 | Scale photo in Drive | Saved in the app's photo folder; deleted after 30 days | S M |
| RT-13 | Returned message on Telegram | Bot message within ~1 minute | M |

## 6. My games, reminders and moments

| ID | Case | Expected | Cover |
|---|---|---|---|
| MY-01 | My games list | Borrowed games with due chip (End of day / date / overdue days) | A |
| MY-02 | Tap a borrowed game | Opens its page; Back returns home | A |
| MY-03 | 10 pm reminder | Message for games due today and still out | M S |
| MY-04 | 9 am overdue reminder | One nudge the morning after (not daily) | M S U |
| MY-05 | Member blocked the bot | Reminder row says skipped with a reason; nothing crashes | U S |
| MY-06 | Share a moment | Photo, caption, consent; goes to crew; shows on the game page after approval | A |

## 7. Crew

| ID | Case | Expected | Cover |
|---|---|---|---|
| CR-01 | Crew badge and dashboard button | Only for active rows in the Crew tab; members have none | A U |
| CR-02 | Removed crew | Loses access within a minute (Crew tab is never cached) | U M |
| CR-03 | Tiles | Crew checks, borrowed/returned today, out, overdue, on shelf; tap jumps | A |
| CR-04 | Crew check | View photos, typed and expected grams; "Count the pieces in the box, then choose": All pieces here frees it; Pieces missing needs a second tap and takes the copy out of use (not Missing) | A |
| CR-05 | Out now / Recent rows | Tap opens that game's page (copies, who has it); Back returns to Today | A |
| CR-06 | Set shelf, weight, status | On the game's page: shelf + weight save with one Save per copy; Mark missing / Take out of use need a reason; status change keeps a history (StatusEvents) | A S |
| CR-06a | Games list | Search by title, sticker code or shelf; filter chips (Out, Missing, Not weighed, No shelf, Videos to check) with counts; Back from a game keeps search and scroll | A |
| CR-07 | Found it, back on shelf | On the copy's card; Missing copy back to Active | A |
| CR-08 | Video ticks | On the game's page: Watch, then Watched and OK, for hook / how-to | A |
| CR-09 | Add a game | Creates game and boxes; shows QR stickers; new box opens for members | A |
| CR-10 | Box photo | Upload replaces the cover | A M |
| CR-11 | Lend to someone without Telegram | Name + CG; loan marked by crew | A |
| CR-12 | Approve or hide moments | Approved show to members | A |

## 8. Sheet, data and backend

| ID | Case | Expected | Cover |
|---|---|---|---|
| SH-01 | Crew edits a row by hand (title, shelf, tick) | App shows it within a minute | S M |
| SH-02 | Settings change (`max_loan_days`, `featured`) | Takes effect within a minute | S M |
| SH-03 | Extra columns added by crew | App never overwrites them | U |
| SH-04 | Two people borrow the same box at the same second | Only one gets it | U |
| SH-05 | Tampered or old sign-in (initData) | Refused; writes need sign-in under 1 hour | U |
| SH-06 | Request ids | A repeated write is answered once | U |
| SH-07 | Daily 03:00 job | Health row added; old photos cleaned | S |
| SH-08 | Triggers healthy | `sendQueued` every minute; queued messages leave within ~1 minute | S M |

## 9. Accessibility and privacy

| ID | Case | Expected | Cover |
|---|---|---|---|
| AX-01 | Large font / 200% text | Nothing cut off or overlapping | M |
| AX-02 | Screen reader labels on buttons and covers | Read sensibly | A (axe, 8 screens × light/dark) M |
| AX-03 | Contrast in light and dark | At least 4.5:1 for text | A (axe) |
| AX-04 | Screens look as designed | Screenshot comparison of 8 screens × light/dark | A |
| PR-01 | No weights or tokens in the public repo | Weight scan before every push | U |
| PR-02 | Privacy page linked from the bot | Opens | M |

## Debugging on a phone

- **Android:** Telegram → Settings → long-press the version number twice → "Enable WebView Debug"; then `chrome://inspect` on a PC.
- **iPhone:** Telegram → Settings → tap the version number 10 times → "Allow Web View Inspection"; then Safari → Develop on a Mac.
- **Telegram Desktop (beta):** Settings → Advanced → Experimental → "Enable webview inspection"; right-click → Inspect.

Source: https://core.telegram.org/bots/webapps (Testing Mini Apps).

## Automation to add next (ranked)

1. **Staging bot in Telegram's test environment** (separate test account and BotFather), so every **M** case can run without touching real members.
2. ~~fast-check property tests~~ **Done** (`shared/properties.test.ts`, 16 rules × ~100 random cases each): sign-in, tampering, expiry, request parsing, return day, CG, sticker codes.
3. ~~axe-core and screenshot comparisons~~ **Done** (`web/e2e/quality.spec.ts`; `npm run e2e:quality`). After an intended design change run `npm run e2e:look:update` and commit the new baselines.
4. **Eruda debug console** behind a `?debug` flag, for testers' phones.
5. **Nightly `clasp run` smoke test** against a staging Sheet, plus a small k6 load burst on staging (never production).
