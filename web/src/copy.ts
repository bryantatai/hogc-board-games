// Every word the member reads lives here (≤ 12 words a screen). Change wording in one place.

export const T = {
  brand: 'Board Games',
  crew: 'Crew',

  available: (n: number, of: number) => `Available · ${n} of ${of}`,
  out: 'Out',
  outWith: (initials: string) => `Out · with ${initials}`,
  outWithYou: 'Out · with you',
  missing: 'Missing',
  checking: 'Crew is checking',
  inactive: 'Inactive · hidden from members',
  shelf: 'Shelf',
  endOfDay: 'End of day',
  borrow: 'Borrow',

  newPlayer: 'New player',
  yourName: 'Name',
  yourCg: 'Your CG',
  cgPlaceholder: 'Your CG, e.g. BE5',
  agree: 'I agree to the',
  rules: 'rules',
  closeRules: 'Close rules',
  rule1: 'Back by end of day',
  rule2: 'Weigh it when you return',
  rule3: 'We keep only your name and CG',

  haveFun: 'Have fun!',
  reminderOn: 'Reminder on Telegram',
  done: 'Done',

  returnTitle: 'Return',
  returnForThem: 'Return for them',
  returnItForThem: 'Return it for them',
  threeSteps: '3 steps',
  step1: 'Box on scale',
  step2: 'Snap the scale',
  step3: 'Type the number',
  takePhoto: 'Take photo',
  fromGallery: 'Choose from gallery',
  preparingPhoto: 'Preparing photo…',
  photoFailed: "Couldn't use that photo. Try again.",
  checkPhoto: 'Can you read it?',
  checkPhotoHint: 'The number on the scale should be clear.',
  yourPhoto: 'Your scale photo',
  retake: 'Retake',
  usePhoto: 'Use photo',
  typeNumber: 'Type the number',
  grams: (n: string) => `${n} grams`,
  noNumberYet: 'No number yet',
  checkingWeight: 'Checking…',
  numberPad: 'Number pad',
  deleteKey: 'Delete',
  submit: 'Submit',
  thanks: 'Thanks!',
  putBack: 'Put it back on shelf',
  offTitle: 'Weight looks off',
  countPieces: 'Count the pieces',
  snapAgain: (left: number) => `Snap & type again · ${left} try left`,
  crewTitle: 'Crew will check',
  leaveAtHelpdesk: 'Leave it at the Helpdesk',
  alreadyBackTitle: 'Already back',
  alreadyBackHint: 'This copy has been returned.',

  dashboard: 'Dashboard',
  crewDashboard: 'Crew dashboard',
  refresh: 'Refresh',
  tabToday: 'Today',
  tabGames: (n: number) => `Games · ${n}`,
  tabMembers: (n: number) => `Members · ${n}`,
  outNow: 'Out now',
  overdue: 'Overdue',
  overdueDays: (n: number) => `Overdue · ${n} day${n === 1 ? '' : 's'}`,
  dueToday: 'Due today',
  crewChecks: 'Crew checks',
  borrowedToday: 'Borrowed today',
  returnedToday: 'Returned today',
  onShelf: (of: number) => `On shelf (of ${of})`,
  noChecks: 'Nothing to check.',
  nothingOut: 'Every game is on the shelf.',
  recent: 'Recent',
  noActivity: 'No activity yet.',
  evBorrowed: 'borrowed',
  evReturned: 'returned',
  evFlagged: 'returned (check)',
  since: (t: string) => `since ${t}`,
  returnedBy: (name: string) => `returned by ${name}`,
  expected: 'Expected',
  typed: 'Typed',
  searchGames: 'Search games',
  searchMembers: 'Search name or CG',
  colGame: 'Game',
  colShelf: 'Shelf',
  colFree: 'Free',
  colOut: 'Out',
  colName: 'Name',
  colCg: 'CG',
  colLoans: 'Loans',
  colJoined: 'Joined',
  missingN: (n: number) => `${n} missing`,
  crewOnly: 'Crew only',
  crewOnlyHint: 'Ask the Helpdesk IC to add you to the Crew tab.',

  takenTitle: 'Just taken',
  takenHint: 'Someone borrowed it first. Try another copy.',
  unconfirmedTitle: "Couldn't confirm",
  unconfirmedHint: 'It may have saved. Check before trying again.',
  checkAgain: 'Check again',

  unknownTitle: "We don't know this sticker",
  unknownHint: 'Check the code on the box, or ask the Helpdesk.',
  scanAnother: 'Scan another sticker',

  outsideTitle: 'Open in Telegram',
  outsideHint: 'The board game library works inside Telegram.',
  outsideButton: 'Open in Telegram',
  stickerCode: (code: string) => `Sticker ${code}`,

  homeTitle: 'Scan a sticker to borrow',
  homeHintCamera: 'Or point your phone camera at the sticker.',
  homeHintNoScanner: 'Point your phone camera at the sticker.',
  scan: 'Scan a sticker',
  scanHint: 'Scan the QR sticker on the box',

  loading: 'Loading',
  stillLoading: 'Still loading…',
  stillSaving: 'Still saving…',
  couldntConfirm: "Couldn't confirm — check again",

  unreachableTitle: "Couldn't load",
  unreachableHint: 'Check your connection, then try again.',
  tryAgain: 'Try again',
  unauthorizedTitle: 'Please reopen the app',
  unauthorizedHint: 'Close it, then open it again from Telegram.',
  setupTitle: 'Not set up yet',
  setupHint: 'Ask the Helpdesk to finish setting up the app.',
} as const;

export const MOODS: Record<string, { emoji: string; label: string }> = {
  fast: { emoji: '⚡', label: 'Fast' },
  party: { emoji: '🎉', label: 'Party' },
  brainy: { emoji: '🧠', label: 'Brainy' },
  liars: { emoji: '🕵️', label: 'Who’s lying?' },
  talk: { emoji: '💬', label: 'Deep talk' },
  mystery: { emoji: '🔎', label: 'Mystery' },
};

/** "2-8" → "2–8"; "3-4 (catalogue)" → "3–4". */
export function playersText(players: string): string {
  return players.replace(/\s*\(.*?\)\s*/g, '').replace(/-/g, '–').trim();
}

/** "15" → "15 min", "15-30" → "15–30 min", "flexible" → "Any", unknown → "". */
export function minutesText(minutes: string): string {
  const m = minutes.trim();
  if (/^\d+$/.test(m)) return `${m} min`;
  if (/^\d+-\d+$/.test(m)) return `${m.replace('-', '–')} min`;
  if (/flexible|varies/i.test(m)) return 'Any length';
  return '';
}
