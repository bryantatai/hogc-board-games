// src/domain/pin.ts · US-NFR-08 AC1, US-IC-01 AC4, PO-06, L-11 (IC PIN exactly 8 digits, crew PIN 6 or more)
// Pure. A PIN setting that breaks the rule makes that view refuse every PIN (it fails closed: `pin_setup`).
export type PinRole = 'crew' | 'ic';

export function validPinSetting(value: string | null | undefined, role: PinRole): boolean {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return false;
  return role === 'ic' ? value.length === 8 : value.length >= 6;
}

/** IC tools warn when both PINs are the same (`pins_same`). */
export function pinsSame(crew: string | null, ic: string | null): boolean {
  return crew !== null && ic !== null && crew === ic;
}

/** What a typed PIN may look like before it is compared (digits only, at most 12). */
export function cleanPinInput(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const s = input.replace(/\s/g, '');
  return /^\d{1,12}$/.test(s) ? s : null;
}

/**
 * Which role a typed PIN opens. `equal` must be constant-time (lib/auth/pin.ts: HMAC both sides, timingSafeEqual).
 * The IC PIN opens crew views too (BR-21). A setting that isn't valid never matches.
 */
export function pinCheck(
  input: unknown,
  settings: { crew: string | null; ic: string | null },
  wanted: PinRole,
  equal: (a: string, b: string) => boolean,
): { ok: true; role: PinRole } | { ok: false; reason: 'wrong' | 'pin_setup' } {
  const crewOk = validPinSetting(settings.crew, 'crew');
  const icOk = validPinSetting(settings.ic, 'ic');
  const pin = cleanPinInput(input);
  // Compare against both settings every time, so the timing doesn't depend on which one matched.
  const isIc = icOk && pin !== null && equal(pin, settings.ic!);
  const isCrew = crewOk && pin !== null && equal(pin, settings.crew!);
  // B-04: a broken CREW_PIN never blocks the IC PIN (which opens crew views too, BR-21).
  if (isIc) return { ok: true, role: 'ic' };
  // NFR-08 AC1 + B-04: a view whose own setting is broken refuses its own PINs ("PIN not set up correctly").
  if (wanted === 'ic' ? !icOk : !crewOk) return { ok: false, reason: 'pin_setup' };
  if (isCrew && wanted === 'crew') return { ok: true, role: 'crew' };
  return { ok: false, reason: 'wrong' };
}
