// initData check with Apps Script's crypto. The algorithm itself lives in shared/initdata.ts.
import { validateInitData, type HmacDeps, type TelegramUser } from '../../shared/initdata.ts';

const appsScriptHmac: HmacDeps = {
  bytes: (s) => Utilities.newBlob(s).getBytes(),
  hmacSha256: (value, key) => Utilities.computeHmacSha256Signature(value, key),
};

/** The signed-in Telegram user, or null. Logs only the reason, never the initData or the token. */
export function authenticate(initData: unknown, maxAgeSec: number, botToken: string): TelegramUser | null {
  const result = validateInitData(
    initData,
    botToken,
    { maxAgeSec, nowSec: Math.floor(Date.now() / 1000) },
    appsScriptHmac,
  );
  if (!result.ok) {
    console.warn(`initData rejected: ${result.reason}`);
    return null;
  }
  return result.user;
}
