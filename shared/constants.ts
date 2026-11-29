// Fixed names and addresses. Changing SITE_URL or BOT_USERNAME means reprinting nothing, but every QR sticker
// points at SITE_URL + "c/<CODE>", so keep that path working (see web/public/404.html).

export const SERVICE_NAME = 'hogc-board-games';

/** The data contract version. Settings!schema_version in the Sheet should match. */
export const SCHEMA_VERSION = 1;

/** The Telegram bot (without @). Its Main Mini App URL is SITE_URL. */
export const BOT_USERNAME = 'hogc_boardgames_bot';

/** Where GitHub Pages serves the Mini App and the sticker redirect pages. */
export const SITE_URL = 'https://bryantatai.github.io/hogc-board-games/';

/** start_param prefix for a copy: "c_CDN-B". */
export const COPY_START_PREFIX = 'c_';

/** Telegram start parameters: up to 64 characters of A-Z a-z 0-9 _ -. */
export const START_PARAM_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** "https://t.me/hogc_boardgames_bot?startapp=c_CDN-B" (opens the Main Mini App with a start parameter). */
export function telegramStartLink(startParam?: string): string {
  const base = `https://t.me/${BOT_USERNAME}?startapp`;
  return startParam && START_PARAM_PATTERN.test(startParam) ? `${base}=${startParam}` : base;
}
