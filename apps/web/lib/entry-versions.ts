/**
 * Web · lib/entry-versions.ts
 * An entry's saved versions, in the shape the versions card draws.
 * Layer: web/lib (pure).
 */

import type { SavedRevision } from './content-admin';
import { fieldForm, type FieldValues } from './custom-field-form';

/** An entry's version as the API gives it. All of its words are in its fields. */
export interface EntryRevision
  extends Omit<SavedRevision, 'postVersion' | 'pageVersion' | 'title' | 'body' | 'excerpt' | 'fields'> {
  readonly entryVersion: number;
  readonly displayName: string | null;
  readonly values: FieldValues;
}

export const entryVersion = ({ displayName, values, ...version }: EntryRevision): SavedRevision => ({
  ...version,
  title: displayName ?? '',
  body: '',
  fields: fieldForm(values),
});
