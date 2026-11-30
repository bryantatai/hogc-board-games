// Script Properties (Apps Script editor → Project Settings → Script properties).
//   BOT_TOKEN        secret, typed in by the maintainer from @BotFather; never logged or returned
//   SHEET_ID         optional; blank → the Sheet this script is attached to
//   DRIVE_FOLDER_ID  the private Drive folder for return photos; created and saved here on first use if blank

export interface Config {
  botToken: string;
  sheetId: string;
  driveFolderId: string;
}

export function readConfig(): Config {
  const props = PropertiesService.getScriptProperties();
  const get = (k: string) => (props.getProperty(k) ?? '').trim();
  return { botToken: get('BOT_TOKEN'), sheetId: get('SHEET_ID'), driveFolderId: get('DRIVE_FOLDER_ID') };
}
