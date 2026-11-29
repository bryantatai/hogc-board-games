// Timestamps are stored as ISO text in Singapore time: "2026-11-29T15:04:05+08:00".
// Singapore has no daylight saving, so a fixed +08:00 offset is always right.

const SGT_OFFSET_MS = 8 * 60 * 60 * 1000;

export function sgtIso(date: Date = new Date()): string {
  return new Date(date.getTime() + SGT_OFFSET_MS).toISOString().slice(0, 19) + '+08:00';
}

/** "2026-11-29" for the given moment, in Singapore. */
export function sgtDate(date: Date = new Date()): string {
  return sgtIso(date).slice(0, 10);
}
