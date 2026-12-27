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
  setFormula(formula: string): GasRange;
  setFontWeight(w: string): GasRange;
  setFontSize(n: number): GasRange;
  setFontColor(c: string): GasRange;
  setBackground(c: string): GasRange;
  setNote(note: string): GasRange;
  setWrap(on: boolean): GasRange;
  setDataValidation(rule: unknown): GasRange;
  protect(): GasProtection;
  setNumberFormat(format: string): GasRange;
  setNumberFormats(formats: string[][]): GasRange;
}

interface GasProtection {
  setDescription(d: string): GasProtection;
  getDescription(): string;
  setWarningOnly(on: boolean): GasProtection;
  remove(): void;
}

interface GasSheet {
  getName(): string;
  getMaxRows(): number;
  setFrozenRows(n: number): void;
  setTabColor(c: string): GasSheet;
  setColumnWidth(col: number, px: number): GasSheet;
  autoResizeColumns(start: number, n: number): GasSheet;
  hideColumns(col: number): void;
  getProtections(type: unknown): GasProtection[];
  setConditionalFormatRules(rules: unknown[]): void;
  getConditionalFormatRules(): unknown[];
  getDataRange(): GasRange;
  getLastRow(): number;
  getLastColumn(): number;
  insertColumnAfter(col: number): GasSheet;
  getRange(row: number, column: number, numRows?: number, numColumns?: number): GasRange;
}

interface GasSpreadsheet {
  getSheetByName(name: string): GasSheet | null;
  insertSheet(name: string, index?: number): GasSheet;
}

interface GasValidationBuilder {
  requireValueInList(values: string[], showDropdown: boolean): GasValidationBuilder;
  requireCheckbox(): GasValidationBuilder;
  setAllowInvalid(on: boolean): GasValidationBuilder;
  build(): unknown;
}

interface GasRuleBuilder {
  whenFormulaSatisfied(f: string): GasRuleBuilder;
  setBackground(c: string): GasRuleBuilder;
  setRanges(r: GasRange[]): GasRuleBuilder;
  build(): unknown;
}

declare const SpreadsheetApp: {
  openById(id: string): GasSpreadsheet;
  getActiveSpreadsheet(): GasSpreadsheet | null;
  newDataValidation(): GasValidationBuilder;
  newConditionalFormatRule(): GasRuleBuilder;
  ProtectionType: { RANGE: unknown };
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
  sleep(milliseconds: number): void;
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
  getProperties(): Record<string, string>;
  setProperty(key: string, value: string): GasProperties;
}

interface GasFolderIterator {
  hasNext(): boolean;
  next(): GasFolder;
}

interface GasFile {
  getId(): string;
  getMimeType(): string;
  getParents(): GasFolderIterator;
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
  forSpreadsheet(book: GasSpreadsheet): { onChange(): { create(): GasTrigger } };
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
  AuthMode: { FULL: string };
  /** Asks for any permission not granted yet (ends the run and shows Google's screen). */
  requireAllScopes(mode: string): void;
  getProjectTriggers(): GasTrigger[];
  deleteTrigger(t: GasTrigger): void;
  newTrigger(handler: string): GasTriggerBuilder;
};

interface GasCache {
  get(key: string): string | null;
  put(key: string, value: string, seconds: number): void;
  remove(key: string): void;
  getAll(keys: string[]): Record<string, string>;
  putAll(values: Record<string, string>, seconds: number): void;
}

/** What Apps Script passes to an installed "on change" trigger. changeType: EDIT, INSERT_ROW, REMOVE_ROW, OTHER… */
interface GasChangeEvent {
  changeType?: string;
}

/** What Apps Script passes to the simple onEdit trigger. */
interface GasEditEvent {
  range?: { getSheet(): { getName(): string } };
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
