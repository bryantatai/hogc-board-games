// Asks Telegram for a member's username (crew "Message" on the dashboard). Nothing is stored or logged but a status.
import type { UsernameLookup } from '../../shared/contact.ts';

export function usernameLookup(botToken: string): UsernameLookup {
  return (tgId) => {
    try {
      const [res] = UrlFetchApp.fetchAll([
        {
          url: `https://api.telegram.org/bot${botToken}/getChat`,
          method: 'post',
          contentType: 'application/json',
          payload: JSON.stringify({ chat_id: tgId }),
          muteHttpExceptions: true,
        },
      ]);
      const status = res?.getResponseCode() ?? 0;
      // 400 "chat not found" / 403: this person never started the bot, or left it.
      if (status === 400 || status === 403) return '';
      if (status !== 200) {
        console.warn(`getChat: ${status}`);
        return null;
      }
      const username = (JSON.parse(res!.getContentText()) as { result?: { username?: unknown } }).result?.username;
      return typeof username === 'string' ? username : '';
    } catch (err) {
      // The error text can contain the URL, which contains the token: log only its name.
      console.warn(`getChat: failed (${err instanceof Error ? err.name : 'unknown'})`);
      return null;
    }
  };
}

export type TelegramStatus = 'connected' | 'no permission' | 'wrong token' | 'no answer';

/**
 * Can this script reach Telegram? Google lets the person running `authorize` leave out single permissions; without
 * "connect to an external service" every message failed for weeks and only the Reminders tab showed it.
 */
export function telegramStatus(botToken: string): TelegramStatus {
  try {
    const [res] = UrlFetchApp.fetchAll([
      { url: `https://api.telegram.org/bot${botToken}/getMe`, method: 'post', contentType: 'application/json', payload: '{}', muteHttpExceptions: true },
    ]);
    const status = res?.getResponseCode() ?? 0;
    return status === 200 ? 'connected' : status === 401 || status === 404 ? 'wrong token' : 'no answer';
  } catch (err) {
    // Never pass the text on: it can contain the URL, which contains the token.
    return /permission|authori[sz]/i.test(String(err)) ? 'no permission' : 'no answer';
  }
}
