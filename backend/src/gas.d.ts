// The small part of Google Apps Script this backend uses. Writing it out (instead of pulling in the full
// @types/google-apps-script) also lists exactly what the test fakes in backend/test/fakes.ts must provide.

interface Console {
  log(...data: unknown[]): void;
  info(...data: unknown[]): void;
  warn(...data: unknown[]): void;
  error(...data: unknown[]): void;
}
// eslint-disable-next-line no-var
declare var console: Console;

type GasCell = string | number | boolean | Date | null;

interface GasRange {
  getValues(): GasCell[][];
  setValues(values: unknown[][]): GasRange;
  setNumberFormat(format: string): GasRange;
  setNumberFormats(formats: string[][]): GasRange;
}

interface GasSheet {
  getName(): string;
  getDataRange(): GasRange;
  getLastRow(): number;
  getLastColumn(): number;
  getRange(row: number, column: number, numRows?: number, numColumns?: number): GasRange;
}

interface GasSpreadsheet {
  getSheetByName(name: string): GasSheet | null;
  insertSheet(name: string): GasSheet;
}

declare const SpreadsheetApp: {
  openById(id: string): GasSpreadsheet;
  getActiveSpreadsheet(): GasSpreadsheet | null;
};

interface GasBlob {
  getBytes(): number[];
}

declare const Utilities: {
  newBlob(data: string | number[], contentType?: string, name?: string): GasBlob;
  base64Decode(encoded: string): number[];
  base64Encode(data: number[]): string;
  /** HMAC-SHA256 of value with key. Bytes are Java bytes (-128…127). */
  computeHmacSha256Signature(value: number[], key: number[]): number[];
  getUuid(): string;
};

interface GasLock {
  tryLock(timeoutInMillis: number): boolean;
  releaseLock(): void;
}

declare const LockService: {
  getScriptLock(): GasLock;
};

interface GasProperties {
  getProperty(key: string): string | null;
  setProperty(key: string, value: string): GasProperties;
}

interface GasFile {
  getId(): string;
  getBlob(): GasBlob;
  setTrashed(trashed: boolean): GasFile;
}

interface GasFolder {
  getId(): string;
  createFile(blob: GasBlob): GasFile;
}

declare const DriveApp: {
  getFolderById(id: string): GasFolder;
  getFileById(id: string): GasFile;
  createFolder(name: string): GasFolder;
};

declare const PropertiesService: {
  getScriptProperties(): GasProperties;
};

interface GasHttpResponse {
  getResponseCode(): number;
  getContentText(): string;
}

interface GasFetchRequest {
  url: string;
  method: 'post';
  contentType: string;
  payload: string;
  muteHttpExceptions: boolean;
}

declare const UrlFetchApp: {
  fetchAll(requests: GasFetchRequest[]): GasHttpResponse[];
};

interface GasTrigger {
  getHandlerFunction(): string;
}

interface GasTriggerBuilder {
  timeBased(): GasClockBuilder;
}

interface GasClockBuilder {
  everyMinutes(n: number): GasClockBuilder;
  everyDays(n: number): GasClockBuilder;
  atHour(h: number): GasClockBuilder;
  nearMinute(m: number): GasClockBuilder;
  inTimezone(tz: string): GasClockBuilder;
  create(): GasTrigger;
}

declare const ScriptApp: {
  getProjectTriggers(): GasTrigger[];
  deleteTrigger(t: GasTrigger): void;
  newTrigger(handler: string): GasTriggerBuilder;
};

interface GasCache {
  get(key: string): string | null;
  put(key: string, value: string, seconds: number): void;
  remove(key: string): void;
}

declare const CacheService: {
  getScriptCache(): GasCache;
};

interface GasTextOutput {
  setMimeType(mimeType: string): GasTextOutput;
}

declare const ContentService: {
  createTextOutput(content: string): GasTextOutput;
  MimeType: { JSON: string; TEXT: string };
};

/** The event Apps Script passes to doGet / doPost. */
interface GasWebEvent {
  postData?: { contents: string; type?: string };
  parameter?: Record<string, string>;
}
