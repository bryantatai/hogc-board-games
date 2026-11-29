// Test-only helpers (Node). Signs initData the way Telegram does, written independently of shared/initdata.ts
// (node:crypto + URLSearchParams, as in Telegram's docs) so the validator is not checked against itself.
import { createHmac } from 'node:crypto';
import type { HmacDeps } from './initdata.ts';

/** A fake token. Real tokens never appear in this repo. */
export const TEST_BOT_TOKEN = '123456:TEST';

const toBuffer = (bytes: number[]) => Buffer.from(bytes.map((b) => b & 0xff));

/** HMAC deps on node:crypto with unsigned bytes. */
export const nodeHmac: HmacDeps = {
  bytes: (s) => [...Buffer.from(s, 'utf8')],
  hmacSha256: (value, key) => [...createHmac('sha256', toBuffer(key)).update(toBuffer(value)).digest()],
};

/** Same, but with signed bytes (-128…127) like Apps Script's Utilities, to catch hex-conversion bugs. */
export const signedHmac: HmacDeps = {
  bytes: (s) => [...new Int8Array(Buffer.from(s, 'utf8'))],
  hmacSha256: (value, key) => [...new Int8Array(createHmac('sha256', toBuffer(key)).update(toBuffer(value)).digest())],
};

export interface InitDataInput {
  user?: Record<string, unknown>;
  authDate?: number;
  startParam?: string;
  extra?: Record<string, string>;
  botToken?: string;
  /** "form" encodes spaces as "+" (URLSearchParams); "percent" as "%20" (encodeURIComponent). */
  encoding?: 'form' | 'percent';
}

export const nowSec = () => Math.floor(Date.now() / 1000);

/** A signed initData string, as Telegram would hand it to the Mini App. */
export function signInitData(input: InitDataInput = {}): string {
  const fields: Record<string, string> = {
    auth_date: String(input.authDate ?? nowSec()),
    chat_instance: '-1234567890123',
    chat_type: 'sender',
    user: JSON.stringify(input.user ?? { id: 100000001, first_name: 'Test', username: 'test', allows_write_to_pm: true }),
    ...(input.startParam ? { start_param: input.startParam } : {}),
    ...input.extra,
  };
  const dcs = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(input.botToken ?? TEST_BOT_TOKEN).digest();
  const hash = createHmac('sha256', secret).update(dcs).digest('hex');
  const all = { ...fields, hash };
  if (input.encoding === 'percent') {
    return Object.entries(all)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
  }
  return new URLSearchParams(all).toString();
}
