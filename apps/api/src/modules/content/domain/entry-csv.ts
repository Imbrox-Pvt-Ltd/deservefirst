/**
 * Content · domain/entry-csv.ts
 * An entry as a row of a file, and a row as what an entry may hold.
 *
 * Written for somebody with a spreadsheet: one line per value of a list, a
 * link as `words <address>`, a reference by the handle or name of what it
 * points at. What a value may be is not decided here: `custom-field-values.ts`
 * checks it as it checks one typed into the form.
 * Layer: domain (pure).
 */

import {
  ENTRY_COLUMNS, ENTRY_IMPORT_LIMITS, fieldColumn, handleFrom, isEntryColumn, isListKind, itemKind, pointsAt,
  type FieldReference, type ImportProblemDto, type ReferenceKind,
} from '@deservefirst/contracts';

import { csvCell, parseCsvLine, splitCsvLines } from '../../../core/entity-toolkit';
import {
  ContentInvariantError, type ContentRefusal, type MetaobjectDefinition, type MetaobjectEntry, type MetaobjectFieldDefinition,
} from './content';
import { checkedValue, readFieldValue, valueCheck } from './custom-field-values';
import { entryTarget } from './entry-values';
import { cleanTemplateSuffix } from './blog-post-input';
import { calendarDate } from './field-dates';
import { publishMoment } from './publish-moment';

type Fields = Pick<MetaobjectDefinition, 'fields'>;

/** What a reference is written as. An id stands in for one with no name left. */
export type ReferenceNames = (reference: FieldReference) => string | null;

const BY_ID = 'id:';

// --- out ---------------------------------------------------------------------

/** A text that begins with the mark `csvCell` adds gets one more, so that reading takes off exactly one. */
const MARKED = /^'+[=+\-@\t\r\n＝＋－＠]/;
const cell = (value: string): string => csvCell(MARKED.test(value) ? `'${value}` : value);
/** A number may begin with a minus and is no formula. */
const PLAIN_NUMBER = /^-\d+(?:\.\d+)?$/;

export const csvHeader = ({ fields }: Fields): string =>
  [...ENTRY_COLUMNS, ...fields.map(({ key }) => fieldColumn(key))].map(cell).join(',');

export function csvRow({ fields }: Fields, entry: MetaobjectEntry, names: ReferenceNames): string {
  return [
    entry.handle,
    entry.status,
    entry.publishedAt === null ? '' : entry.publishedAt.toISOString(),
    entry.templateSuffix ?? '',
    ...fields.map((field) => written(field, entry.values[field.key], names)),
  ]
    .map((value) => (PLAIN_NUMBER.test(value) ? `"${value}"` : cell(value)))
    .join(',');
}

function written(field: MetaobjectFieldDefinition, value: unknown, names: ReferenceNames): string {
  if (value === null || value === undefined) return '';
  const items = isListKind(field.type) ? (Array.isArray(value) ? value : []) : [value];
  return items.map((item) => writtenItem(field, item, names)).join('\n');
}

function writtenItem(field: MetaobjectFieldDefinition, item: unknown, names: ReferenceNames): string {
  const kind = itemKind(field.type);
  const target = pointsAt(field.type);
  const parts = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
  if (target === 'mixed') {
    const reference = { kind: parts.kind as ReferenceKind, id: String(parts.id ?? '') };
    return `${reference.kind}:${names(reference) ?? `${BY_ID}${reference.id}`}`;
  }
  if (target !== null) {
    const reference = { kind: target, id: String(item) };
    const name = names(reference);
    if (name === null) return `${BY_ID}${reference.id}`;
    // The type goes without saying where the field takes only one.
    return target === 'entry' && field.contentTypeId ? name.slice(name.indexOf('/') + 1) : name;
  }
  if (kind === 'link') return parts.text ? `${String(parts.text)} <${String(parts.url)}>` : String(parts.url);
  if (kind === 'rating') return String(parts.value ?? '');
  return String(item);
}

// --- in ----------------------------------------------------------------------

/** A reference as the file names it, to be found in the store. */
export interface NamedReference {
  readonly kind: ReferenceKind;
  /** An entry's type, when the field takes one only. */
  readonly contentTypeId: string | null;
  readonly name: string;
}

export interface CsvRow {
  readonly row: number;
  readonly handle: string;
  readonly status: 'draft' | 'published' | null;
  /** As an instant, or null to leave it. Written without an offset, it is on the store's clock. */
  readonly publishAt: string | null;
  /** Null for the theme's own, undefined when the file has no such column. */
  readonly template: string | null | undefined;
  /** Checked, with null for a cell left empty. References still hold what the file calls them. */
  readonly values: Readonly<Record<string, unknown>>;
  readonly problems: readonly ImportProblemDto[];
}

export interface CsvPlan {
  /** Which field or column each cell of a row is. Null for one that is not read. */
  readonly columns: readonly ({ readonly field: MetaobjectFieldDefinition } | { readonly column: string } | null)[];
  readonly ignored: readonly string[];
  readonly lines: readonly { readonly row: number; readonly text: string }[];
  readonly separator: string;
  /** Rows whose handle an earlier one has, by the earlier one. */
  readonly repeats: ReadonlyMap<number, number>;
}

const refused = (reason: ContentRefusal, detail: string, params: Record<string, string | number> = {}) =>
  new ContentInvariantError('csv', detail, reason, params);

/** A comma, or what a spreadsheet uses where the comma is the decimal mark. */
function separatorOf(header: string): string {
  const outside = header.replace(/"[^"]*"/g, '');
  return [',', ';', '\t'].reduce((best, one) => (outside.split(one).length > outside.split(best).length ? one : best));
}

const WIDEST = 500;

/** What the file's first row says, or a refusal of the file as a whole. */
export function planCsv(csv: string, { fields }: Fields): CsvPlan {
  const text = csv.replace(/^\ufeff/, '');
  const [header, ...rest] = splitCsvLines(text);
  if (!header || header.trim() === '') throw refused('entryImport.error.empty', 'the file is empty');
  const separator = separatorOf(header);
  const byName = new Map(fields.map((field) => [field.name.trim().toLowerCase(), field]));
  const ignored: string[] = [];
  const seen = new Set<string>();
  const names = parseCsvLine(header, separator);
  // Every row is read as wide as the first.
  if (names.length > WIDEST) throw refused('entryImport.error.tooWide', `a file has at most ${WIDEST} columns`, { max: WIDEST });
  const columns = names.map((raw) => {
    const name = raw.trim();
    const lower = name.toLowerCase();
    const field = isEntryColumn(lower)
      ? undefined
      : fields.find(({ key }) => fieldColumn(key) === lower || `values.${key}` === lower) ?? byName.get(lower);
    const column = field ? fieldColumn(field.key) : lower;
    if (!field && !isEntryColumn(lower)) {
      if (name !== '') ignored.push(name.slice(0, 80));
      return null;
    }
    if (seen.has(column)) throw refused('entryImport.error.columnTwice', `the column "${name}" is there twice`, { column: name });
    seen.add(column);
    return field ? { field } : { column };
  });
  if (seen.size === 0) throw refused('entryImport.error.noColumns', 'no column of the file is a field of this content type');
  // Counted from the header, which is row 1, and by rows as a spreadsheet shows them.
  const lines = rest.flatMap((line, at) => (line.split(separator).join('').replace(/"/g, '').trim() === '' ? [] : [{ row: at + 2, text: line }]));
  if (lines.length === 0) throw refused('entryImport.error.empty', 'the file has no rows');
  if (lines.length > ENTRY_IMPORT_LIMITS.rows) {
    throw refused('entryImport.error.tooManyRows', `a file holds at most ${ENTRY_IMPORT_LIMITS.rows} rows`, { max: ENTRY_IMPORT_LIMITS.rows, count: lines.length });
  }
  const handleAt = columns.findIndex((column) => column !== null && 'column' in column && column.column === 'handle');
  return { columns, ignored: ignored.slice(0, 40), lines, separator, repeats: handleAt < 0 ? new Map() : repeatedHandles(lines, handleAt, separator) };
}

/** Known before the first row is read, so that a file taken up halfway is judged as it was at first. */
function repeatedHandles(lines: CsvPlan['lines'], at: number, separator: string): ReadonlyMap<number, number> {
  const first = new Map<string, number>();
  const repeats = new Map<number, number>();
  for (const { row, text } of lines) {
    const handle = handleFrom(unmarked(parseCsvLine(text, separator)[at] ?? ''));
    if (handle === '') continue;
    const earlier = first.get(handle);
    if (earlier === undefined) first.set(handle, row);
    else repeats.set(row, earlier);
  }
  return repeats;
}

const unmarked = (value: string): string => (MARKED.test(value) ? value.slice(1) : value);

/** One row, every cell checked by the rules of its field. Each row has its own allowance for patterns. */
export function readCsvRow({ columns, separator, repeats }: CsvPlan, line: { readonly row: number; readonly text: string }, timeZone: string): CsvRow {
  const problems: ImportProblemDto[] = [];
  const values: Record<string, unknown> = {};
  const own: Record<string, string> = {};
  const check = valueCheck();
  const attempt = (column: string, read: () => void) => {
    try {
      read();
    } catch (error) {
      problems.push(problemOf(line.row, column, error));
    }
  };

  const cells = parseCsvLine(line.text, separator);
  columns.forEach((column, at) => {
    if (column === null) return;
    const text = unmarked(cells[at] ?? '');
    if ('column' in column) {
      own[column.column] = text.trim();
      return;
    }
    const { field } = column;
    attempt(fieldColumn(field.key), () => {
      const stored = checkedValue(entryTarget(field), readCell(field, text, separator), check);
      values[field.key] = stored === null ? null : readFieldValue(field.type, stored);
    });
  });

  // Text past the last column belongs to no field. Most often a comma parted a text that had no quotes.
  const spare = cells.findLastIndex((cell) => cell.trim() !== '') + 1;
  if (spare > columns.length) {
    problems.push(problemOf(line.row, null, refused('entryImport.error.tooManyCells', `the row has ${spare} cells for ${columns.length} columns`, { cells: spare, columns: columns.length })));
  }

  const earlier = repeats.get(line.row);
  if (earlier !== undefined) {
    problems.push(problemOf(line.row, 'handle', refused('entryImport.error.handleTwice', `row ${earlier} has the same handle`, { row: earlier })));
  }
  const word = (own.status ?? '').toLowerCase();
  const status = PUBLISHED.has(word) ? 'published' : DRAFT.has(word) ? 'draft' : null;
  attempt('status', () => {
    if (word !== '' && status === null) {
      throw new ContentInvariantError('status', 'must be published or draft', 'entryImport.error.status');
    }
  });
  let publishAt: string | null = null;
  attempt('publish_date', () => {
    if (!own.publish_date) return;
    publishAt = publishMoment(own.publish_date, timeZone, 'publish_date')?.toISOString() ?? null;
  });
  let template: string | null | undefined;
  attempt('template', () => {
    if (own.template !== undefined) template = cleanTemplateSuffix(own.template);
  });
  return {
    row: line.row,
    handle: own.handle ?? '',
    status,
    publishAt,
    template,
    values,
    problems,
  };
}

export function problemOf(row: number, column: string | null, error: unknown): ImportProblemDto {
  const { reason, params, message, status } = (error ?? {}) as { reason?: string; params?: Record<string, string | number>; message?: string; status?: number };
  // Anything without a reason of its own is ours, and its words are not for a merchant.
  if (!reason || (status !== undefined && status >= 500)) {
    return { row, column, reason: 'entryImport.error.unknown', detail: 'could not be imported', params: {} };
  }
  return { row, column, reason, detail: message ?? '', params: params ?? {} };
}

/** Entries are published or drafts; pages and posts are called visible or hidden. Both are understood. */
const PUBLISHED = new Set(['published', 'visible', 'publié', 'publiée', 'active']);
const DRAFT = new Set(['draft', 'hidden', 'brouillon', 'masqué', 'masquée']);

/** A spreadsheet writes these in capitals, and in its own language. */
const YES = new Set(['true', 'yes', '1', 'vrai', 'oui']);
const NO = new Set(['false', 'no', '0', 'faux', 'non']);

/** What the form would have sent for the same thing. */
function readCell(field: MetaobjectFieldDefinition, text: string, separator: string): unknown {
  if (text.trim() === '') return null;
  if (!isListKind(field.type)) return readItem(field, text, separator);
  return text.split(/\r\n|\r|\n/).filter((line) => line.trim() !== '').map((line) => readItem(field, line, separator));
}

function readItem(field: MetaobjectFieldDefinition, text: string, separator: string): unknown {
  switch (itemKind(field.type)) {
    case 'boolean': {
      const word = text.trim().toLowerCase();
      return YES.has(word) ? true : NO.has(word) ? false : text;
    }
    case 'link': {
      const written = text.trim();
      const from = written.endsWith('>') ? written.lastIndexOf('<') : -1;
      return from < 0
        ? { text: '', url: written }
        : { text: written.slice(0, from).trim(), url: written.slice(from + 1, -1).trim() };
    }
    case 'mixed_reference': {
      const colon = text.indexOf(':');
      return { kind: text.slice(0, Math.max(colon, 0)).trim().toLowerCase(), id: text.slice(colon + 1).trim() };
    }
    case 'date': {
      // A date and time where only a day is asked for is a day with a clock on it.
      const day = text.trim();
      return calendarDate(day) ?? day;
    }
    case 'single_line_text':
    case 'multi_line_text':
    case 'rich_text':
      return text;
    case 'decimal':
    case 'rating': {
      const amount = text.trim();
      // Where the columns are not parted by commas, one is the decimal mark.
      return separator === ';' && /^-?\d+,\d+$/.test(amount) ? amount.replace(',', '.') : amount;
    }
    default:
      return text.trim();
  }
}

/** A reference to something by its id, for one the store has no name for. */
export const idIn = (name: string): string | null => (name.startsWith(BY_ID) ? name.slice(BY_ID.length) : null);

/** The same value with each name replaced by the id it was found under. Null for a name not found. */
export function withIds(
  field: MetaobjectFieldDefinition,
  value: unknown,
  idOf: (reference: NamedReference) => string | null,
): { readonly value: unknown; readonly missing: string | null } {
  const target = pointsAt(field.type);
  if (target === null || value === null) return { value, missing: null };
  let missing: string | null = null;
  const found = (item: unknown): unknown => {
    const { kind, id } = target === 'mixed' ? (item as FieldReference) : { kind: target, id: String(item) };
    const held = idIn(id) ?? idOf({ kind, contentTypeId: kind === 'entry' ? field.contentTypeId ?? null : null, name: id });
    if (held === null) missing ??= id;
    return target === 'mixed' ? { kind, id: held } : held;
  };
  return { value: Array.isArray(value) ? value.map(found) : found(value), missing };
}

/** Every name a row uses, so that a batch of rows is looked up at once. */
export function namesIn(fields: readonly MetaobjectFieldDefinition[], rows: readonly CsvRow[]): readonly NamedReference[] {
  const names: NamedReference[] = [];
  for (const { values } of rows) {
    for (const field of fields) {
      if (values[field.key]) {
        withIds(field, values[field.key], (reference) => {
          names.push(reference);
          return '';
        });
      }
    }
  }
  return names;
}
