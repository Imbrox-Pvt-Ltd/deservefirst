/**
 * Contracts · entry-import.ts
 * Entries in and out of a file: its columns, its limits, and what a screen is
 * told of an import.
 * Layer: contracts.
 */

import type { ContentImportState } from './content-types';

export const ENTRY_IMPORT_LIMITS = {
  /** As `csv` in `text-limits.ts`. */
  bytes: 1024 * 1024,
  /** Not counting the first, which names the columns. */
  rows: 5_000,
} as const;

/** Columns every type has beside its fields. A field of the same key is written `values.{key}`. */
export const ENTRY_COLUMNS = ['handle', 'status', 'publish_date', 'template'] as const;
export type EntryColumn = (typeof ENTRY_COLUMNS)[number];

export const isEntryColumn = (name: string): name is EntryColumn =>
  (ENTRY_COLUMNS as readonly string[]).includes(name);

/** The column a field is written in. */
export const fieldColumn = (key: string): string => (isEntryColumn(key) ? `values.${key}` : key);

/** Why one row was left out. Rows count as a spreadsheet does: the columns' names are row 1. */
export interface ImportProblemDto {
  readonly row: number;
  /** Null when it is the row as a whole. */
  readonly column: string | null;
  /** The key of the sentence to show, with what goes in it. */
  readonly reason: string;
  readonly detail: string;
  readonly params: Readonly<Record<string, string | number>>;
}

export interface EntryImportDto {
  readonly id: string;
  readonly definitionId: string;
  readonly fileName: string;
  readonly state: ContentImportState;
  /** Whether the file is still being read. Nothing can be confirmed until it has been. */
  readonly checking: boolean;
  /** Whether it is being worked on, so that a screen asks again. */
  readonly busy: boolean;
  readonly canUndo: boolean;
  readonly version: number;
  readonly totalRows: number;
  /** In a preview, how many would be; afterwards, how many were. */
  readonly createdRows: number;
  readonly updatedRows: number;
  readonly failedRows: number;
  /** Already as the file has them. */
  readonly unchangedRows: number;
  /** New ones asked to be published by somebody who may not: they start as drafts. */
  readonly heldAsDrafts: number;
  /** Columns of the file that are no field of this type, and are not read. */
  readonly ignoredColumns: readonly string[];
  /** The first ones; `failedRows` says how many rows there are. */
  readonly problems: readonly ImportProblemDto[];
  readonly userName: string | null;
  readonly createdAt: string;
  readonly finishedAt: string | null;
}

/** A piece of an export. Ask again with `after` until it is null, and join the pieces. */
export interface EntryExportDto {
  readonly csv: string;
  readonly after: string | null;
}
