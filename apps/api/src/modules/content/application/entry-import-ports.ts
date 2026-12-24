/**
 * Content · application/entry-import-ports.ts
 * What an import needs from outside: a reader for its file, a place to keep
 * how far it is, and the ids behind the names a file uses.
 * Layer: application.
 */

import type { ContentImportState, FieldReference, ImportProblemDto } from '@deservefirst/contracts';

import type { CsvRow, MetaobjectDefinition, MetaobjectEntry, NamedReference, ReferenceNames } from '../domain';
import type { FieldReader } from './custom-field-values';

/** A file opened on a thread of its own. */
export interface FileOfEntries {
  /** Columns that are no field of the type. */
  readonly ignored: readonly string[];
  readonly total: number;
  /** The next rows, or null after the last. */
  next(): Promise<readonly CsvRow[] | null>;
  close(): Promise<void>;
}

export interface FileToRead {
  readonly csv: string;
  readonly fields: MetaobjectDefinition['fields'];
  readonly timeZone: string;
  /** Rows up to this one are left unread. */
  readonly after: number;
}

export type OpenEntryFile = (file: FileToRead) => Promise<FileOfEntries>;

export interface ImportCounts {
  readonly created: number;
  readonly updated: number;
  readonly unchanged: number;
  readonly failed: number;
  readonly heldAsDrafts: number;
}

/** How far it is, written once a batch. */
export interface ImportProgress extends ImportCounts {
  /** The last row dealt with. */
  readonly row: number;
  readonly problems: readonly ImportProblemDto[];
}

/** What the person who asked may do, kept because the work goes on without them. */
export interface ImportRights {
  readonly publish: boolean;
  readonly files: boolean;
  /** Pages, posts and blogs, which an app may not be allowed to read. */
  readonly content: boolean;
}

export interface EntryImport extends ImportProgress {
  readonly id: string;
  readonly definitionId: string;
  readonly fileName: string;
  readonly state: ContentImportState;
  /** Null until the whole file has been read once. */
  readonly total: number | null;
  readonly ignored: readonly string[];
  readonly rights: ImportRights;
  /** How often it was taken up without getting any further. */
  readonly tries: number;
  readonly userId: string | null;
  readonly userName: string | null;
  readonly createdAt: Date;
  readonly finishedAt: Date | null;
  readonly version: number;
}

export type ImportChange = Partial<
  Omit<EntryImport, 'id' | 'definitionId' | 'fileName' | 'version' | 'createdAt'> & { readonly source: null; readonly confirmedAt: Date }
>;

/** What an entry held before, so that it can be put back. */
export type EntryBefore = Pick<MetaobjectEntry, 'version' | 'values' | 'status' | 'publishedAt' | 'templateSuffix'>;

export interface ImportedRow {
  readonly row: number;
  readonly entryId: string;
  readonly action: 'created' | 'updated';
  /** The version the import left. Zero from just before the save until just after it. */
  readonly entryVersion: number;
}

/** Of the open store only. */
export interface ImportStore {
  create(entry: EntryImport, source: string): Promise<void>;
  find(id: string): Promise<EntryImport | null>;
  sourceOf(id: string): Promise<string | null>;
  /** The newest first. */
  recent(definitionId: string): Promise<readonly EntryImport[]>;
  /** One that is being worked on, whichever type it is for. */
  working(): Promise<EntryImport | null>;
  /** Ones nobody has touched since: whoever worked on them is gone. */
  left(since: Date): Promise<readonly EntryImport[]>;
  /** Null when somebody else changed it first. */
  change(entry: EntryImport, to: ImportChange): Promise<EntryImport | null>;
  rows(importId: string): Promise<readonly ImportedRow[]>;
  before(importId: string, row: number): Promise<EntryBefore | null>;
  plan(importId: string, row: ImportedRow, before: EntryBefore | null): Promise<void>;
  settle(importId: string, row: number, entryVersion: number): Promise<void>;
  forget(importId: string, row: number): Promise<void>;
  /** Drops what undoing old imports would need, and previews nobody confirmed. */
  tidy(finishedBefore: Date, previewedBefore: Date): Promise<void>;
}

export type FoundName = { readonly id: string } | 'several';

/** The names records go by in a file, both ways. Of the open store only. */
export interface EntryFileNames {
  find(names: readonly NamedReference[], reader: FieldReader): Promise<(name: NamedReference) => FoundName | null>;
  of(references: readonly FieldReference[], reader: FieldReader): Promise<ReferenceNames>;
}
