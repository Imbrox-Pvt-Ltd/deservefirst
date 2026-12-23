/**
 * Storefront · domain/content-types.ts
 * Content types and entries as their pages and themes are given them.
 * Layer: domain (pure).
 */

import type { ContentTypeSettings, EntryOrder } from '@deservefirst/contracts';

import type { EntryRow } from './drops/custom-fields';

/** A type as themes and addresses need it. */
export interface ContentTypeRow {
  readonly id: string;
  /** Its key, which names its templates. */
  readonly type: string;
  readonly name: string;
  readonly description: string | null;
  readonly settings: ContentTypeSettings;
  /** Its fields in order, with the names a person reads. */
  readonly fields: readonly { readonly key: string; readonly name: string; readonly type: string }[];
  readonly updatedAt: Date | null;
}

/** An entry with what its own page needs beside its fields. */
export interface PublicEntry extends EntryRow {
  readonly typeId: string;
  readonly templateSuffix: string | null;
  readonly publishedAt: Date | null;
  readonly updatedAt: Date | null;
}

export interface EntrySlice {
  readonly order: EntryOrder;
  readonly limit: number;
  readonly offset: number;
}
