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
