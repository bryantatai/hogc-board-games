// Times from the server ("2026-11-30T21:05:00+08:00", always Singapore) as crew read them.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2027-01-03" → "3 Jan". */
export const dayText = (day: string): string => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1] ?? ''}`;

/** "21:05" today, else "29 Nov 21:05". */
export function when(iso: string, today: string): string {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(iso)) return iso;
  return iso.startsWith(today) ? iso.slice(11, 16) : dayAndTime(iso, today);
}

/** "29 Nov 21:05", with the year when it isn't this year: "29 Nov 2025 21:05". */
export function dayAndTime(iso: string, today: string): string {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(iso)) return iso;
  const year = iso.slice(0, 4) === today.slice(0, 4) ? '' : ` ${iso.slice(0, 4)}`;
  return `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}${year} ${iso.slice(11, 16)}`;
}
