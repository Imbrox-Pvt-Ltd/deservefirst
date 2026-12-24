/**
 * Content · domain/entry-values.ts
 * What an entry may hold, by the rules a post's own fields follow.
 *
 * One set of rules for both: a kind of value is checked, cleaned and read in
 * `custom-field-values.ts`, whoever holds it, so a new kind is added once.
 * Layer: domain (pure).
 */

import { CUSTOM_FIELD_TYPES, canBeUnique, canFilterBy, holdsEntries } from '@deservefirst/contracts';

import { patternTime } from '../../../core/entity-toolkit';
import { ContentInvariantError, type MetaobjectDefinition, type MetaobjectFieldDefinition } from './content';
import { checkedValue, readFieldValue, valueCheck, type ValueCheck } from './custom-field-values';
import { fieldRulesFrom } from './field-rules';
import type { ValueTarget } from './value-refusal';

export const entryTarget = (field: MetaobjectFieldDefinition): ValueTarget => ({
  name: field.name,
  type: field.type,
  pointer: `values.${field.key}`,
  rules: field.rules,
});

/**
 * The same field in another language: no longer than it may be, and cleaned the same way.
 *
 * Its choices and its pattern describe the original, which is also what filters
 * compare: « Facile » is a good translation of the choice "Easy".
 * Nor is there a least length: Japanese says in two letters what English says in ten.
 */
export const translationTarget = (field: MetaobjectFieldDefinition): ValueTarget => ({
  ...entryTarget(field),
  rules: { maxLength: field.rules?.maxLength },
});

/**
 * An entry's values as they will be stored: known fields only, each of its own
 * kind, nothing for one left empty.
 *
 * An unknown key is refused rather than ignored: silently dropping a value the
 * merchant typed is worse than telling them the field does not exist.
 */
export async function checkedEntryValues(
  definition: Pick<MetaobjectDefinition, 'type' | 'fields'>,
  values: Readonly<Record<string, unknown>>,
  check: ValueCheck = valueCheck(),
): Promise<Record<string, unknown>> {
  for (const key of Object.keys(values)) {
    if (!definition.fields.some((field) => field.key === key)) {
      throw new ContentInvariantError('values', `"${key}" is not a field on ${definition.type}`, 'content.field.unknown', { field: key });
    }
  }
  const checked: Record<string, unknown> = {};
  for (const field of definition.fields) {
    await check.turn();
    const stored = checkedValue(entryTarget(field), values[field.key], check);
    if (stored !== null) checked[field.key] = readFieldValue(field.type, stored);
    else if (field.required) throw missing(field);
  }
  return checked;
}

const missing = ({ key, name }: MetaobjectFieldDefinition): ContentInvariantError =>
  new ContentInvariantError(`values.${key}`, `"${name}" is required`, 'content.error.valueRequired', { field: name });

/**
 * Values each checked already, elsewhere: only whether all are there that must be.
 * An import checks its file on a thread of its own, where a slow pattern holds up nobody.
 */
export function completeEntryValues(
  { fields }: Pick<MetaobjectDefinition, 'fields'>,
  values: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const held = shownValues({ fields }, values);
  for (const field of fields) if (field.required && (held[field.key] ?? null) === null) throw missing(field);
  return held;
}

/** An entry's values without the ones of fields its type no longer shows. */
export const shownValues = (
  definition: Pick<MetaobjectDefinition, 'fields'>,
  values: Readonly<Record<string, unknown>>,
): Record<string, unknown> =>
  Object.fromEntries(definition.fields.flatMap(({ key }) => (key in values ? [[key, values[key]]] : [])));

/** What an entry holds in fields taken off its type, which a save must not lose. */
export const hiddenValues = (
  definition: Pick<MetaobjectDefinition, 'hiddenFields'>,
  values: Readonly<Record<string, unknown>>,
): Record<string, unknown> => shownValues({ fields: definition.hiddenFields }, values);

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** A content type's fields as they were sent: only what a field has, of known kinds. */
export function entryFieldsFrom(sent: unknown): readonly MetaobjectFieldDefinition[] {
  if (!Array.isArray(sent)) throw new ContentInvariantError('fields', 'must be a list', 'content.list.invalid');
  // One allowance for all of its patterns, as for the values of one entry.
  const time = patternTime();
  return sent.map((entry: unknown) => {
    const field = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const type = CUSTOM_FIELD_TYPES.find((known) => known === field.type);
    if (!type) throw new ContentInvariantError('fields', 'is not a kind of field this platform has', 'customField.error.type');
    const key = text(field.key);
    const name = text(field.name) || key;
    const rules = fieldRulesFrom(field.rules, { name, type }, `fields.${key}.rules`, time);
    return {
      key,
      name,
      type,
      required: field.required === true,
      description: text(field.description) || null,
      ...(holdsEntries(type) ? { contentTypeId: text(field.contentTypeId) || null } : {}),
      ...(Object.keys(rules).length > 0 ? { rules } : {}),
      // A switch its kind cannot have is dropped, as one left on when the kind changed.
      ...(field.filterable === true && canFilterBy(type) ? { filterable: true } : {}),
      ...(field.uniqueValues === true && canBeUnique(type) ? { uniqueValues: true } : {}),
    };
  });
}
