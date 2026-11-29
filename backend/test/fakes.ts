// In-memory stand-ins for the Apps Script services in backend/src/gas.d.ts, for running the built Code.gs in a
// Node vm. They behave like the real ones where it matters: signed bytes from Utilities, 1-based ranges, a
// data range that covers every written row, and DriveApp / UrlFetchApp that fail loudly if anything calls them.
import { createHmac, randomUUID } from 'node:crypto';

type Cell = string | number | boolean | Date | null;

const toSigned = (buf: Buffer): number[] => [...new Int8Array(buf.buffer, buf.byteOffset, buf.length)];
const toBuffer = (v: number[] | string): Buffer => (typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v.map((b) => b & 0xff)));

export class FakeRange {
  readonly sheet: FakeSheet;
  readonly row: number;
  readonly col: number;
  readonly numRows: number;
  readonly numCols: number;
  constructor(sheet: FakeSheet, row: number, col: number, numRows: number, numCols: number) {
    this.sheet = sheet;
    this.row = row;
    this.col = col;
    this.numRows = numRows;
    this.numCols = numCols;
  }
  getValues(): Cell[][] {
    return Array.from({ length: this.numRows }, (_, r) =>
      Array.from({ length: this.numCols }, (_, c) => this.sheet.values[this.row - 1 + r]?.[this.col - 1 + c] ?? ''),
    );
  }
  setValues(values: Cell[][]): FakeRange {
    if (values.length !== this.numRows || values.some((r) => r.length !== this.numCols)) {
      throw new Error('The number of rows or columns in the data does not match the range.');
    }
    values.forEach((r, i) =>
      r.forEach((v, j) => {
        const row = (this.sheet.values[this.row - 1 + i] ??= []);
        row[this.col - 1 + j] = v;
      }),
    );
    return this;
  }
  setNumberFormat(format: string): FakeRange {
    for (let r = 0; r < this.numRows; r++)
      for (let c = 0; c < this.numCols; c++) this.sheet.formats.set(`${this.row + r}:${this.col + c}`, format);
    return this;
  }
}

export class FakeSheet {
  readonly name: string;
  values: Cell[][];
  readonly formats = new Map<string, string>();
  constructor(name: string, values: Cell[][]) {
    this.name = name;
    this.values = values.map((r) => [...r]);
  }
  getName(): string {
    return this.name;
  }
  getLastRow(): number {
    let last = 0;
    this.values.forEach((r, i) => {
      if (r.some((v) => v !== '' && v !== null && v !== undefined)) last = i + 1;
    });
    return last;
  }
  getLastColumn(): number {
    return Math.max(0, ...this.values.map((r) => r.length));
  }
  getDataRange(): FakeRange {
    return new FakeRange(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn()));
  }
  getRange(row: number, col: number, numRows = 1, numCols = 1): FakeRange {
    if (row < 1 || col < 1) throw new Error('Range coordinates start at 1.');
    return new FakeRange(this, row, col, numRows, numCols);
  }
}

export class FakeSpreadsheet {
  readonly sheets = new Map<string, FakeSheet>();
  constructor(tabs: Record<string, Cell[][]>) {
    for (const [name, values] of Object.entries(tabs)) this.sheets.set(name, new FakeSheet(name, values));
  }
  getSheetByName(name: string): FakeSheet | null {
    return this.sheets.get(name) ?? null;
  }
}

export interface FakeWorld {
  book: FakeSpreadsheet;
  props: Record<string, string>;
  lockAvailable: boolean;
  calls: { openById: string[]; getActive: number; locks: number; releases: number };
  logs: string[];
}

/** The globals to put in the vm context, plus handles for the test to inspect. */
export function fakeServices(world: FakeWorld): Record<string, unknown> {
  const textOutput = (content: string) => {
    const out = {
      content,
      mimeType: 'TEXT',
      setMimeType(m: string) {
        out.mimeType = m;
        return out;
      },
      getContent: () => out.content,
    };
    return out;
  };
  const forbidden = (name: string) =>
    new Proxy(
      {},
      {
        get: (_t, prop) => () => {
          throw new Error(`${name}.${String(prop)} must not be called in this step`);
        },
      },
    );
  return {
    SpreadsheetApp: {
      openById: (id: string) => {
        world.calls.openById.push(id);
        return world.book;
      },
      getActiveSpreadsheet: () => {
        world.calls.getActive++;
        return world.book;
      },
    },
    Utilities: {
      newBlob: (s: string) => ({ getBytes: () => toSigned(Buffer.from(s, 'utf8')) }),
      computeHmacSha256Signature: (value: number[] | string, key: number[] | string) =>
        toSigned(createHmac('sha256', toBuffer(key)).update(toBuffer(value)).digest()),
      getUuid: () => randomUUID(),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => {
          world.calls.locks++;
          return world.lockAvailable;
        },
        releaseLock: () => {
          world.calls.releases++;
        },
      }),
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k: string) => world.props[k] ?? null }),
    },
    ContentService: { createTextOutput: textOutput, MimeType: { JSON: 'JSON', TEXT: 'TEXT' } },
    DriveApp: forbidden('DriveApp'),
    UrlFetchApp: forbidden('UrlFetchApp'),
    console: {
      log: (...a: unknown[]) => world.logs.push(a.join(' ')),
      info: (...a: unknown[]) => world.logs.push(a.join(' ')),
      warn: (...a: unknown[]) => world.logs.push(a.join(' ')),
      error: (...a: unknown[]) => world.logs.push(a.join(' ')),
    },
  };
}
