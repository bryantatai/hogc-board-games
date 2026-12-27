// In-memory stand-ins for the Apps Script services in backend/src/gas.d.ts, for running the built Code.gs in a
// Node vm. They behave like the real ones where it matters: signed bytes from Utilities, 1-based ranges, a
// data range that covers every written row, and DriveApp / UrlFetchApp that fail loudly if anything calls them.
import { createHmac, randomUUID } from 'node:crypto';

type Cell = string | number | boolean | Date | null;

const toSigned = (buf: Buffer): number[] => [...new Int8Array(buf.buffer, buf.byteOffset, buf.length)];
const toBuffer = (v: number[] | string): Buffer => (typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v.map((b) => b & 0xff)));

/** Counts Sheet format calls across all fakes (performance guard in the tests). */
export const world_calls = { formatCalls: 0, reads: 0 };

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
    world_calls.reads++;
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
  /** A header formula like ={"↳ game (auto)"; ARRAYFORMULA(…)}: the fake keeps the formula and shows the header text. */
  setFormula(formula: string): FakeRange {
    this.sheet.formulas.set(`${this.row}:${this.col}`, formula);
    const header = /^=\{"([^"]*)"/.exec(formula)?.[1] ?? formula;
    const row = (this.sheet.values[this.row - 1] ??= []);
    row[this.col - 1] = header;
    return this;
  }
  private style(key: string, value: unknown): FakeRange {
    for (let r = 0; r < this.numRows; r++)
      for (let c = 0; c < this.numCols; c++) this.sheet.styles.set(`${this.row + r}:${this.col + c}:${key}`, value);
    return this;
  }
  setFontWeight(w: string) {
    return this.style('weight', w);
  }
  setFontSize(n: number) {
    return this.style('size', n);
  }
  setFontColor(c: string) {
    return this.style('color', c);
  }
  setBackground(c: string) {
    return this.style('bg', c);
  }
  setNote(n: string) {
    return this.style('note', n);
  }
  setWrap(on: boolean) {
    return this.style('wrap', on);
  }
  setDataValidation(rule: unknown) {
    return this.style('validation', rule);
  }
  protect() {
    const p = { description: '', warningOnly: false, removed: false, api: null as unknown };
    this.sheet.protections.push(p);
    const api = {
      setDescription: (d: string) => ((p.description = d), api),
      getDescription: () => p.description,
      setWarningOnly: (on: boolean) => ((p.warningOnly = on), api),
      remove: () => {
        p.removed = true;
      },
    };
    p.api = api;
    return api;
  }
  setNumberFormats(formats: string[][]): FakeRange {
    world_calls.formatCalls++;
    formats.forEach((r, i) => r.forEach((f, j) => this.sheet.formats.set(`${this.row + i}:${this.col + j}`, f)));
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
  readonly formulas = new Map<string, string>();
  readonly styles = new Map<string, unknown>();
  readonly protections: { description: string; warningOnly: boolean; removed: boolean; api: unknown }[] = [];
  readonly hidden = new Set<number>();
  frozenRows = 0;
  tabColor = '';
  rules: unknown[] = [];
  getMaxRows(): number {
    return Math.max(1000, this.values.length);
  }
  setFrozenRows(n: number): void {
    this.frozenRows = n;
  }
  setTabColor(c: string): FakeSheet {
    this.tabColor = c;
    return this;
  }
  setColumnWidth(): FakeSheet {
    return this;
  }
  autoResizeColumns(): FakeSheet {
    return this;
  }
  hideColumns(col: number): void {
    this.hidden.add(col);
  }
  getProtections() {
    return this.protections.filter((p) => !p.removed).map((p) => p.api as GasProtection);
  }
  getConditionalFormatRules(): unknown[] {
    return [...this.rules];
  }
  /** Like the real one: everything to the right moves one over (notes, formats and helper formulas too). */
  insertColumnAfter(col: number): FakeSheet {
    this.values = this.values.map((r) => (r.length > col ? [...r.slice(0, col), '', ...r.slice(col)] : r));
    for (const m of [this.formats, this.formulas, this.styles] as Map<string, unknown>[]) {
      const moved = [...m].map(([k, v]) => {
        const [row, c, ...rest] = k.split(':');
        return [[row, Number(c) > col ? Number(c) + 1 : c, ...rest].join(':'), v] as const;
      });
      m.clear();
      for (const [k, v] of moved) m.set(k, v);
    }
    return this;
  }
  setConditionalFormatRules(rules: unknown[]): void {
    this.rules = rules;
  }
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
  insertSheet(name: string, _index?: number): FakeSheet {
    const s = new FakeSheet(name, []);
    this.sheets.set(name, s);
    return s;
  }
}

export interface FakeWorld {
  book: FakeSpreadsheet;
  props: Record<string, string>;
  lockAvailable: boolean;
  calls: { openById: string[]; getActive: number; locks: number; releases: number };
  logs: string[];
  /** Bot API calls made through UrlFetchApp, and what Telegram answers (default 200 ok). */
  telegram?: { sent: { url: string; body: Record<string, unknown> }[]; reply?: (body: Record<string, unknown>) => { code: number; text: string } };
  triggers?: { handler: string; every: string }[];
  /** CacheService script cache (values with no expiry in tests). */
  cache?: Map<string, string>;
  drive: {
    folders: Map<string, { name: string }>;
    files: { id: string; folderId: string; name: string; contentType: string; size: number; bytes?: number[] }[];
  };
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
  const folderOf = (id: string, name: string) => {
    if (!world.drive.folders.has(id)) world.drive.folders.set(id, { name });
    return {
      getId: () => id,
      createFile: (blob: { name: string; contentType: string; size: number; getBytes(): number[] }) => {
        const fileId = `file-${world.drive.files.length + 1}`;
        world.drive.files.push({ id: fileId, folderId: id, name: blob.name, contentType: blob.contentType, size: blob.size, bytes: blob.getBytes() });
        return { getId: () => fileId };
      },
    };
  };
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
      newDataValidation: () => {
        const rule: Record<string, unknown> = {};
        const b = {
          requireValueInList: (values: string[]) => ((rule.list = values), b),
          requireCheckbox: () => ((rule.checkbox = true), b),
          setAllowInvalid: (on: boolean) => ((rule.allowInvalid = on), b),
          build: () => rule,
        };
        return b;
      },
      newConditionalFormatRule: () => {
        const rule: Record<string, unknown> = {};
        const b = {
          whenFormulaSatisfied: (f: string) => ((rule.formula = f), b),
          setBackground: (c: string) => ((rule.background = c), b),
          setRanges: () => b,
          build: () => rule,
        };
        return b;
      },
      ProtectionType: { RANGE: 'RANGE' },
    },
    Utilities: {
      newBlob: (data: string | number[], contentType = '', name = '') => {
        const bytes = typeof data === 'string' ? Buffer.from(data, 'utf8') : toBuffer(data);
        return { getBytes: () => toSigned(bytes), contentType, name, size: bytes.length };
      },
      base64Decode: (s: string) => toSigned(Buffer.from(s, 'base64')),
      base64Encode: (bytes: number[]) => toBuffer(bytes).toString('base64'),
      computeHmacSha256Signature: (value: number[] | string, key: number[] | string) =>
        toSigned(createHmac('sha256', toBuffer(key)).update(toBuffer(value)).digest()),
      getUuid: () => randomUUID(),
      sleep: () => undefined,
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
      getScriptProperties: () => {
        const p = {
          getProperty: (k: string) => world.props[k] ?? null,
          getProperties: () => ({ ...world.props }),
          setProperty: (k: string, v: string) => {
            world.props[k] = v;
            return p;
          },
        };
        return p;
      },
    },
    ContentService: { createTextOutput: textOutput, MimeType: { JSON: 'JSON', TEXT: 'TEXT' } },
    CacheService: {
      getScriptCache: () => {
        const c = (world.cache ??= new Map());
        return {
          get: (k: string) => c.get(k) ?? null,
          put: (k: string, v: string) => void c.set(k, v),
          remove: (k: string) => void c.delete(k),
          getAll: (keys: string[]) => Object.fromEntries(keys.filter((k) => c.has(k)).map((k) => [k, c.get(k)!])),
          putAll: (values: Record<string, string>) => {
            for (const [k, v] of Object.entries(values)) c.set(k, v);
          },
        };
      },
    },
    DriveApp: {
      createFolder: (name: string) => folderOf(`folder-${world.drive.folders.size + 1}`, name),
      getFileById: (id: string) => {
        const f = world.drive.files.find((x) => x.id === id);
        if (!f) throw new Error(`No item with the given ID could be found (${id}).`);
        return {
          getId: () => id,
          getMimeType: () => f.contentType,
          getParents: () => {
            let done = false;
            return { hasNext: () => !done, next: () => ((done = true), { getId: () => f.folderId }) };
          },
          getBlob: () => ({ getBytes: () => f.bytes ?? [] }),
          setTrashed: (t: boolean) => ((f as { trashed?: boolean }).trashed = t),
        };
      },
      getFolderById: (id: string) => {
        const f = world.drive.folders.get(id);
        if (!f) throw new Error(`No item with the given ID could be found (${id}).`);
        return folderOf(id, f.name);
      },
    },
    UrlFetchApp: {
      fetchAll: (reqs: { url: string; payload: string }[]) =>
        reqs.map((r) => {
          const body = JSON.parse(r.payload) as Record<string, unknown>;
          (world.telegram ??= { sent: [] }).sent.push({ url: r.url, body });
          const reply = world.telegram.reply?.(body) ?? { code: 200, text: '{"ok":true}' };
          return { getResponseCode: () => reply.code, getContentText: () => reply.text };
        }),
    },
    ScriptApp: (() => {
      const list = () => (world.triggers ??= []);
      const builder = (handler: string) => {
        const t = { handler, every: '' };
        const b = {
          timeBased: () => b,
          forSpreadsheet: () => ((t.every = 'change'), b),
          onChange: () => b,
          everyMinutes: (n: number) => ((t.every = `${n}m`), b),
          everyDays: (n: number) => ((t.every = `${n}d`), b),
          atHour: (h: number) => ((t.every += `@${h}`), b),
          nearMinute: () => b,
          inTimezone: (tz: string) => ((t.every += ` ${tz}`), b),
          create: () => (list().push(t), { getHandlerFunction: () => handler }),
        };
        return b;
      };
      return {
        getProjectTriggers: () => list().map((t) => ({ getHandlerFunction: () => t.handler, _t: t })),
        deleteTrigger: (x: { _t: unknown }) => {
          const l = list();
          l.splice(l.indexOf(x._t as never), 1);
        },
        newTrigger: builder,
        AuthMode: { FULL: 'FULL' },
        requireAllScopes: (mode: string) => void world.logs.push(`requireAllScopes ${mode}`),
      };
    })(),
    console: {
      log: (...a: unknown[]) => world.logs.push(a.join(' ')),
      info: (...a: unknown[]) => world.logs.push(a.join(' ')),
      warn: (...a: unknown[]) => world.logs.push(a.join(' ')),
      error: (...a: unknown[]) => world.logs.push(a.join(' ')),
    },
  };
}
