// The crew guide and questions (Dashboard → Help). Words only; screens/HelpScreens.tsx draws them.
// Each step is one short line and a picture. `more` is the detail behind "More", for those who want it.
// Everyone can read the published app's code: no weights, tolerances, Sheet link or names here.
// Pictures: web/public/guide/<pic>.webp, drawn by docs/how-to-videos/guide-pics.cjs in the planning repo.

export interface Step {
  text: string;
  pic: Pic;
  more?: string[];
}
export interface Guide {
  id: GuideId;
  icon: string;
  title: string;
  /** Extra words people may search for. */
  words: string;
  steps: Step[];
}
export interface Question {
  q: string;
  a: string;
  guide?: GuideId;
  words?: string;
}

/** Every picture: its height when 390 wide, and what it shows. */
export const PICS = {
  scan: [300, 'A phone scanning the QR sticker on a game box'],
  'borrow-day': [330, 'Choosing the day to bring it back, then Borrow'],
  weigh: [300, 'A game box on the scale'],
  camera: [300, 'A photo of the box on the scale'],
  putback: [300, 'A box going back into the Games Cart'],
  tiles: [300, 'The Today tiles: out now, overdue, crew checks'],
  overdue: [240, 'A late game with the name and CG of who has it'],
  message: [300, 'A friendly message asking for the game back'],
  'return-for': [260, 'The Return for button on a box that is out'],
  check: [330, 'A crew check on the dashboard'],
  count: [300, 'An open box with its pieces counted'],
  'check-buttons': [240, 'The All pieces here and Pieces missing buttons'],
  games: [240, 'The Games tab with its search box'],
  place: [330, 'Tapping Games Cart as the place for a box'],
  'read-scale': [330, 'The Read the scale and Save buttons'],
  missing: [260, 'The Mark missing and Take out of use buttons'],
  reason: [300, 'Picking a reason'],
  found: [240, 'The Found it button'],
  add: [240, 'The Add button beside the search box'],
  'add-form': [400, 'The form for a new game'],
  download: [260, 'The Download QR stickers button'],
  stick: [330, 'A printed sticker going onto a box'],
  settings: [220, 'The settings button at the top of the crew dashboard'],
  'crew-name': [260, 'A name typed in, and the Make a link button'],
  'crew-link': [260, 'The Send on Telegram button'],
  'crew-join': [420, 'The Join button in Telegram'],
  plug: [330, 'The scale plugged into a power bank or socket'],
  solid: [300, 'The blue light on the scale, steady'],
  'scale-empty': [240, 'The scale on the dashboard, saying Empty'],
  'scale-weight': [240, 'The scale on the dashboard, showing a weight'],
  hotspot: [390, 'Phone 1 with its hotspot on, set to 2.4 GHz'],
  blink: [240, 'The blue light blinking slowly'],
  wifi: [430, 'Phone 2 joining the Wi-Fi called HOGC-Scale, password boardgames'],
  'scale-page': [430, "The scale's page: pick the hotspot and type its password"],
  linked: [390, 'The scale connected to the hotspot of phone 1'],
  lights: [430, 'No light: no power. Quick blink: joining Wi-Fi. Slow blink: no Wi-Fi'],
  replug: [330, 'Unplugging the scale for 5 seconds'],
  zero: [240, 'The Zero button on the scale card'],
  clear: [300, 'Lifting everything off the scale'],
  middle: [300, 'A box in the middle of the scale, away from the wall'],
} as const satisfies Record<string, readonly [number, string]>;
export type Pic = keyof typeof PICS;

export type GuideId = 'borrow' | 'night' | 'overdue' | 'check' | 'place' | 'missing' | 'add' | 'crew' | 'scale' | 'hotspot' | 'fix';

export const GUIDES: readonly Guide[] = [
  {
    id: 'night',
    icon: '🌙',
    title: 'Every game night',
    words: 'start daily routine duty dashboard today',
    steps: [
      { text: 'Look at Today', pic: 'tiles', more: ['Tap any tile to see the games behind it.', 'The page updates by itself while it is open.'] },
      { text: 'Message whoever is late', pic: 'message', more: ['Tap Overdue, then Message under the game. Telegram opens with the text written: check it and tap Send.', 'No Telegram username? Find them through their CG, shown under the game.', 'Telegram also reminds them, if they allowed messages: 10 pm on the day, and 9 am once it is late.'] },
      { text: 'Clear the crew checks', pic: 'check', more: ['These came back with a weight that looked off, or while the scale was off. No one can borrow them until you finish the check.'] },
    ],
  },
  {
    id: 'borrow',
    icon: '🎲',
    title: 'Borrow and return a game',
    words: 'show someone member new user scan sticker qr weigh photo',
    steps: [
      { text: 'Scan the sticker on the box', pic: 'scan', more: ['Use Scan a sticker in the app, or the phone camera.', 'First time: they type their CG and agree to the rules.'] },
      { text: 'Tap Borrow, put it on the scale', pic: 'weigh', more: ['Then tap Weigh now. If the app asks for a number instead, type the grams the scale shows.', 'More than one game? Tap Add another game. Weigh them one box at a time.', 'Not the usual weight? Count the pieces and weigh again. They can still borrow it, and crew see a note.'] },
      { text: 'Pick a day, tap Borrow', pic: 'borrow-day', more: ['Most games go back the same day.'] },
      { text: 'Returning? Put it on the scale', pic: 'weigh', more: ['In My games, tap Return and scan the sticker again.', 'Then tap Weigh now. If the app asks for a number instead, type the grams the scale shows.'] },
      { text: 'Take a photo of it', pic: 'camera', more: ['Show the whole box on the scale. If the scale has a display, the number must be readable.'] },
      { text: 'Put it back', pic: 'putback', more: ['The app says where it goes.', 'If the weight looks off, count the pieces and weigh again. Off twice: leave it at the Helpdesk for a crew check.'] },
    ],
  },
  {
    id: 'overdue',
    icon: '⏰',
    title: 'Get a late game back',
    words: 'overdue late chase who has out return for them',
    steps: [
      { text: 'Tap Overdue: see who has it', pic: 'overdue' },
      { text: 'Message them', pic: 'message', more: ['Tap Message under the game. Telegram opens with the text written: check it and tap Send.', 'No Telegram username? Find them through their CG, shown under the game.'] },
      { text: 'Box already here? Return it for them', pic: 'return-for', more: ['Tap the game, find the box that is out, then tap Return for (their name). You weigh it and take the photo.', 'No time to weigh? Tap Crew: skip weighing. Count the pieces, then tap All here, return it.'] },
    ],
  },
  {
    id: 'check',
    icon: '🛎️',
    title: 'Do a crew check',
    words: 'weight off pieces missing count flagged photos crew will check',
    steps: [
      { text: 'Find the box at the Helpdesk', pic: 'check', more: ['Dashboard, Today, Crew checks.', 'View photos shows what the member took.'] },
      { text: 'Count the pieces', pic: 'count', more: ['The rule book usually lists what should be inside.'] },
      { text: 'Tap what you found', pic: 'check-buttons', more: ['All pieces here: the box can be borrowed again.', 'All here, but the weight is old? Tick Save as new crew weight first.', 'Pieces missing: tap twice. The box is taken out of use and the borrower gets a message.', 'Pieces turned up later? Open the game and tap Back in use.'] },
    ],
  },
  {
    id: 'place',
    icon: '📍',
    title: 'Set the place and weight',
    words: 'location shelf cart cupboard weigh not weighed no place',
    steps: [
      { text: 'Tap Games and find it', pic: 'games', more: ['Search by name or by sticker code, like SPL-A.', 'The chips No place and Not weighed list what is left to do.'] },
      { text: 'Tap a place', pic: 'place', more: ['Place not listed? Type it. It becomes a button next time.', 'Shelf is optional, for places with shelf codes.'] },
      { text: 'Put the box on the scale', pic: 'weigh', more: ['Closed box, all pieces inside. Weigh again if pieces are added or the box changes.'] },
      { text: 'Tap Read the scale, then Save', pic: 'read-scale', more: ['Not using the connected scale? Type the grams.', 'A box with no weight goes to a crew check at every return.'] },
    ],
  },
  {
    id: 'missing',
    icon: '🧩',
    title: 'A box is missing or damaged',
    words: 'lost cannot find broken take out of use inactive found',
    steps: [
      { text: 'Open the game, tap one of these', pic: 'missing', more: ["Mark missing: you can't find the box.", 'Take out of use: it is here, but damaged or incomplete.'] },
      { text: 'Pick why', pic: 'reason', more: ['Tap the same button again to save it. No one can borrow that box now.'] },
      { text: 'Back again? Tap Found it', pic: 'found', more: ['For a box you took out of use, the button says Back in use.'] },
    ],
  },
  {
    id: 'add',
    icon: '➕',
    title: 'Add a game and its QR sticker',
    words: 'new game print sticker qr code download label',
    steps: [
      { text: 'Tap Games, then Add', pic: 'add' },
      { text: 'Fill it in, then Save', pic: 'add-form', more: ['You need a title and a weight for every box. The rest can wait.', 'Two boxes of the same game? Tap + Copy.'] },
      { text: 'Tap Download QR stickers', pic: 'download', more: ["It is on every game's page too, for a lost or torn sticker.", 'It opens a page in your browser. Tap Download PDF.'] },
      { text: 'Print, cut, stick', pic: 'stick', more: ['A4, 8 stickers a page. Print at 100%, not "fit to page".', 'Match the code on the sticker to the box, like SPL-A.'] },
    ],
  },
  {
    id: 'crew',
    icon: '👥',
    title: 'Add a crew member',
    words: 'telegram id invite link settings remove access helpdesk ic join',
    steps: [
      { text: 'Crew dashboard: tap ⚙️', pic: 'settings', more: ['Only the Helpdesk IC sees ⚙️. Not you? Ask the IC.'] },
      { text: 'Type their name', pic: 'crew-name', more: ['Used the app before? They show in a list: tap Add twice, and you are done.', 'Never used it? Tap Make a link.'] },
      { text: 'Send them the link', pic: 'crew-link', more: ['It works once, for 7 days. Send it only to that person, not to a group.', 'Wrong person? Tap Cancel link.'] },
      { text: 'They open it and tap Join', pic: 'crew-join', more: ['It must open in Telegram.', 'To remove someone: ⚙️, then Remove beside their name.'] },
    ],
  },
  {
    id: 'scale',
    icon: '⚖️',
    title: 'Set up the scale',
    words: 'plug power usb blue light church wifi weigh',
    steps: [
      { text: 'Plug in the USB-C cable', pic: 'plug', more: ['A power bank or a wall socket. Some power banks switch off by themselves; use a socket if that happens.'] },
      { text: 'Wait for a steady blue light', pic: 'solid', more: ['At church it joins the church Wi-Fi by itself. This can take a minute.'] },
      { text: 'Check it says Empty', pic: 'scale-empty', more: ['Dashboard, Today, at the top.'] },
      { text: 'Try one box', pic: 'scale-weight', more: ['You see its weight? All set.'] },
    ],
  },
  {
    id: 'hotspot',
    icon: '📶',
    title: 'Use the scale on a phone hotspot',
    words: 'no church wifi internet phone 192.168.4.1 hogc-scale boardgames connect',
    steps: [
      { text: 'Phone 1: turn its hotspot on', pic: 'hotspot', more: ['Only needed where there is no church Wi-Fi. You need 2 phones.', 'iPhone: turn on Maximise Compatibility, and stay on the Personal Hotspot screen. Android: set the band to 2.4 GHz.'] },
      { text: 'Plug the scale in, wait for a slow blink', pic: 'blink', more: ['The slow blink means it found no Wi-Fi it knows, and is ready for you.'] },
      { text: 'Phone 2: join Wi-Fi HOGC-Scale', pic: 'wifi', more: ['Password: boardgames. The phone may warn there is no internet. Stay connected.'] },
      { text: 'Phone 2: open 192.168.4.1', pic: 'scale-page', more: ["Type 192.168.4.1 in the browser. Pick phone 1's hotspot, type its password, tap Join.", 'It did not join? Join HOGC-Scale again and open this page: a red line says why, like a wrong password.'] },
      { text: 'Steady blue light? Connected', pic: 'linked', more: ['Keep phone 1 near the scale with its hotspot on. Phone 2 can go back to normal.', 'The scale remembers one Wi-Fi only. Back at church, turn the hotspot off, then do steps 2 to 4 again and pick church Wi-Fi.', "If it asks for a username, use the scale's own login, not yours. The Helpdesk IC can help."] },
    ],
  },
  {
    id: 'fix',
    icon: '🛠️',
    title: 'The scale is not working',
    words: 'off offline zero needs zeroing wrong weight broken blinking light',
    steps: [
      { text: 'Look at its blue light', pic: 'lights' },
      { text: 'Says Off? Unplug it for 5 seconds', pic: 'replug', more: ['Plug it back in and wait 1 minute.', 'Slow blink? It has not joined its Wi-Fi. Wait 3 more minutes: it tries again by itself.', 'Still a slow blink? Follow "Use the scale on a phone hotspot" from step 2, but pick church Wi-Fi.', "If it asks for a username, use the scale's own login, not yours. The Helpdesk IC can help."] },
      { text: 'Needs zeroing? Take everything off', pic: 'clear' },
      { text: 'Then tap Zero twice', pic: 'zero', more: ['Dashboard, Today. The second tap says you checked that it is empty.'] },
      { text: 'Weight looks wrong? Centre the box', pic: 'middle', more: ['Nothing may touch the box or the scale: no wall, no cable.', 'Still wrong? Tell the Helpdesk IC. Returns still work: crew count the pieces instead.'] },
    ],
  },
];

export interface QuestionGroup {
  title: string;
  items: Question[];
}

export const QUESTIONS: readonly QuestionGroup[] = [
  {
    title: 'Borrowing and returning',
    items: [
      { q: 'Who has this game?', a: 'Dashboard, Today, Out now. It shows the name and CG. For the past, tap See all beside Recent.', words: 'history borrowed last' },
      { q: 'The box is here but the app says Out', a: 'It was put back without returning it in the app. Open the game and tap Return for (their name).', guide: 'overdue' },
      { q: 'What is a crew check?', a: 'The weight was off when the game came back, or the scale was off. Count the pieces, then tap what you found.', guide: 'check', words: 'crew will check' },
      { q: 'Why weigh a game before borrowing?', a: 'So we can compare before and after. If pieces were already missing, it is not blamed on this borrower.', guide: 'borrow', words: 'twice scale first' },
      { q: 'The same game keeps needing a crew check', a: 'Its crew weight may be old. Count the pieces, tick Save as new crew weight, then tap All pieces here.', guide: 'check', words: 'update wrong weight sheet' },
      { q: 'Which weight in the Sheet is ours?', a: 'The plain weight column in the Copies tab is the crew weight. The blue columns are weights members took. They never change the crew weight.', words: 'member weight column google blue' },
      { q: 'They have no Telegram. Can they borrow?', a: 'Yes. Scan the sticker yourself, then tap Lend to someone without Telegram. Type their name and CG.', words: 'lend visitor friend' },
      { q: 'How many games, and for how long?', a: 'As many games as they like, usually for up to 7 days. The IC can set limits in the Sheet, Settings tab.', words: 'limit maximum days' },
      { q: 'They get no reminders', a: 'They must let the bot message them: open @hogc_boardgames_bot in Telegram and press Start.', words: 'message notification bot' },
      { q: 'It says "Please reopen the app"', a: 'The app was open too long. Close it and open it again from Telegram.', words: 'error sign in expired' },
    ],
  },
  {
    title: 'Games and stickers',
    items: [
      { q: 'Where is the game ID?', a: 'It is the letters before the dash on the sticker. SPL-A is box A of game SPL.', words: 'code copy letter' },
      { q: 'A sticker is torn or lost', a: 'Dashboard, Games, tap the game, then Download QR stickers. Print it and stick it on.', guide: 'add', words: 'print qr' },
      { q: "I can't find a box", a: 'Open the game and tap Mark missing, so no one tries to borrow it.', guide: 'missing', words: 'lost' },
      { q: 'The missing pieces turned up', a: 'Put them in the box. Open the game and tap Back in use.', guide: 'missing', words: 'found' },
      { q: 'How do I change a game’s name or players?', a: 'In the Google Sheet, Games tab: one row per game. Do not change game_id.', words: 'edit title minutes description' },
      { q: 'How do I hide a game?', a: 'In the Google Sheet, Games tab: untick active. For one box only, tap Take out of use in the app.', guide: 'missing', words: 'remove delete' },
      { q: 'How do I change the box picture?', a: 'Dashboard, Games, tap the game, then Box photo at the bottom.', words: 'cover image' },
      { q: 'A video is not showing', a: 'Crew must watch it first. Open the game, tap Watch, then tick Watched and OK.', words: 'youtube how to play' },
      { q: 'What are Moments to approve?', a: 'Photos members shared. Approve shows it on the game page. Hide deletes it.', words: 'photo share' },
    ],
  },
  {
    title: 'Crew',
    items: [
      { q: 'Do I need their Telegram ID?', a: 'No. Pick them from the list, or send them a crew link. The app does the rest.', guide: 'crew', words: 'user id' },
      { q: 'How do I add a crew member?', a: 'The Helpdesk IC taps ⚙️ on the crew dashboard, types their name, then adds them or sends a link.', guide: 'crew', words: 'access dashboard invite telegram id' },
      { q: 'How do I remove a crew member?', a: 'The Helpdesk IC taps ⚙️ on the crew dashboard, then Remove beside their name.', guide: 'crew', words: 'delete leave access' },
    ],
  },
  {
    title: 'Scale',
    items: [
      { q: 'The scale says Off', a: 'Check the cable. Unplug it for 5 seconds, plug it back in, wait 1 minute.', guide: 'fix', words: 'offline light' },
      { q: 'The scale says Needs zeroing', a: 'Take everything off it, then tap Zero twice on the dashboard.', guide: 'fix', words: 'tare negative' },
      { q: 'There is no church Wi-Fi here', a: 'Use a phone hotspot. You need 2 phones.', guide: 'hotspot', words: 'outside camp internet' },
      { q: 'Can people borrow without the scale?', a: 'Yes. If the scale is off, they type the weight from a kitchen scale, or tap No scale here.', words: 'broken off' },
      { q: 'Can people return without the scale?', a: 'Yes. They still take a photo, and it becomes a crew check: you count the pieces.', guide: 'check', words: 'broken' },
    ],
  },
];

const fold = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/wi-fi/g, 'wifi');

/** Every typed word must appear somewhere (in any order). Small words are ignored, so "how do I add crew" works. */
export function matches(text: string, search: string): boolean {
  const hay = fold(text);
  const words = fold(search).split(/[^a-z0-9.@_]+/).filter(Boolean);
  const real = words.filter((w) => !SMALL.has(w));
  return (real.length > 0 ? real : words).every((w) => hay.includes(w));
}
const SMALL = new Set(['how', 'do', 'does', 'i', 'to', 'a', 'an', 'the', 'is', 'are', 'my', 'can', 'what', 'where', 'why', 'it', 'of', 'for', 'in', 'on', 'someone', 'somebody', 'someones']);

export const guideText = (g: Guide) => [g.title, g.words, ...g.steps.flatMap((s) => [s.text, ...(s.more ?? [])])].join(' ');
export const questionText = (q: Question) => [q.q, q.a, q.words ?? ''].join(' ');
