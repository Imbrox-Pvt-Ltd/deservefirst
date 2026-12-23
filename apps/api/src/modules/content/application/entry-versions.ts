/**
 * Content · application/entry-versions.ts
 * What a saved version of an entry holds, and what of it may come back.
 *
 * A version is older than today's rules, today's fields and today's library.
 * So nothing in it is put back as it was found: each value goes through what a
 * value typed now goes through, and one that would be refused leaves the field
 * as it stands. The rest of the version still comes back.
 * Layer: application.
 */

import { stripTags } from '@deservefirst/contracts';

import {
  checkedValue,
  ContentInvariantError,
  entryDisplayName,
  entryTarget,
  readFieldValue,
  type MetaobjectDefinition,
  type MetaobjectEntry,
  type MetaobjectFieldDefinition,
} from '../domain';
import type { FieldReader } from './custom-field-values';

type Values = MetaobjectEntry['values'];

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * An entry's values as a version keeps them.
 *
 * Every field there is has a place, empty ones as null, so a field added later
 * can be told from one that was empty at the time.
 */
export function versionValues(definition: Pick<MetaobjectDefinition, 'fields' | 'hiddenFields'>, values: Values): Values {
  return Object.fromEntries(
    [...definition.fields, ...definition.hiddenFields].map(({ key }) => [key, values[key] ?? null]),
  );
}

/** Whether a save moved anything a version keeps. Hiding or scheduling does not. */
export const valuesMoved = (definition: Pick<MetaobjectDefinition, 'fields'>, before: Values, after: Values): boolean =>
  movedKeys(definition, before, after).length > 0;

export const movedKeys = (
  definition: Pick<MetaobjectDefinition, 'fields'>,
  before: Values,
  after: Values,
): readonly string[] => definition.fields.map(({ key }) => key).filter((key) => !same(before[key], after[key]));

export interface RestoredValues {
  readonly values: Values;
  /** What the fields that kept what they hold now are called. */
  readonly kept: readonly string[];
}

/**
 * The entry's values with a version's put back into them.
 *
 * `allowed` says whether somebody may point this field at what it names: the
 * question a save asks of everything new. Fields the type no longer shows are
 * left exactly as they are.
 */
export async function restoredValues(
  definition: Pick<MetaobjectDefinition, 'fields'>,
  now: Values,
  version: Values,
  reader: FieldReader,
  allowed: (field: MetaobjectFieldDefinition, value: unknown) => Promise<boolean>,
): Promise<RestoredValues> {
  const values: Record<string, unknown> = { ...now };
  const kept: string[] = [];

  for (const field of definition.fields) {
    const was = version[field.key];
    if (was === undefined || same(was, now[field.key])) continue;
    const value = await asToday(field, was);
    const hiddenFile = field.type.endsWith('file_reference') && reader.canSeeFiles === false;
    if (hiddenFile || (value === null && (was !== null || field.required)) || (value !== null && !(await allowed(field, value)))) {
      kept.push(field.name);
    } else if (value === null) {
      delete values[field.key];
    } else {
      values[field.key] = value;
    }
  }
  return { values, kept };
}

/** A version's value by the rules a value typed today follows, or null when there is none left. */
async function asToday(field: MetaobjectFieldDefinition, was: unknown): Promise<unknown> {
  try {
    const stored = checkedValue(entryTarget(field), was);
    return stored === null ? null : readFieldValue(field.type, stored);
  } catch (error) {
    if (error instanceof ContentInvariantError) return null;
    throw error;
  }
}

/** What a search result says of an entry that has no listing of its own: the fields its type names. */
export function entryListingWords(
  definition: MetaobjectDefinition,
  entry: MetaobjectEntry,
): { readonly title: string; readonly description: string } {
  const words = (key: string | null): string => {
    const value = key === null ? undefined : entry.values[key];
    return typeof value === 'string' ? stripTags(value, ' ').replace(/\s+/g, ' ').trim() : '';
  };
  const { seoTitleKey, seoDescriptionKey } = definition.settings;
  return { title: words(seoTitleKey) || entryDisplayName(definition, entry), description: words(seoDescriptionKey) };
}
