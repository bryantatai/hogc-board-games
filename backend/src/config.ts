// Script Properties (Apps Script editor → Project Settings → Script properties).
//   BOT_TOKEN        secret, typed in by the maintainer from @BotFather; never logged or returned
//   SHEET_ID         optional; blank → the Sheet this script is attached to
//   DRIVE_FOLDER_ID  the private Drive folder for return photos; created and saved here on first use if blank
//   SCALE_KEY        secret shared with the connected scale (its secrets.h); blank = no scale accepted

export interface Config {
  botToken: string;
  sheetId: string;
  driveFolderId: string;
  scaleKey: string;
}

export function readConfig(): Config {
  // One round trip for all three (each getProperty is its own call to Google).
  const all = PropertiesService.getScriptProperties().getProperties();
  const get = (k: string) => (all[k] ?? '').trim();
  return { botToken: get('BOT_TOKEN'), sheetId: get('SHEET_ID'), driveFolderId: get('DRIVE_FOLDER_ID'), scaleKey: get('SCALE_KEY') };
}
