/**
 * Content · domain/custom-field-values.ts
 * What each kind of field may hold, and the text it is stored as.
 *
 * Cleaned on the way in, because a theme prints some of these unescaped: rich
 * text goes through the same rules as a post's body, and an address may only
 * be one a reader can safely follow. Everything is stored as the text a theme
 * prints; a list is stored as JSON.
 * Layer: domain (pure).
 */

import {
  CUSTOM_FIELD_LIMITS,
  holdsEntries,
  isRichTextBlank,
  sanitiseRichText,
  type CustomFieldDefinition,
  type CustomFieldType,
} from '@deservefirst/contracts';

import { ContentInvariantError, type ContentRefusal, type MetaobjectDefinition } from './content';
import { isFollowable } from './followable-url';

/** `namespace.key`, the name a value travels under. */
export const fieldNameOf = (field: Pick<CustomFieldDefinition, 'namespace' | 'key'>): string =>
  `${field.namespace}.${field.key}`;

const WHOLE = /^-?\d{1,15}$/;
const DECIMAL = /^-?\d{1,20}(\.\d{1,20})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isCalendarDate(text: string): boolean {
  if (!DATE.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

const isBlank = (value: unknown): boolean =>
  value === null ||
  value === undefined ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0);

/** The refusal names the field, and points at it so a form can say it beside it. */
export function fieldRefusal(
  field: CustomFieldDefinition,
  detail: string,
  reason: ContentRefusal,
  params: Readonly<Record<string, string | number>> = {},
): ContentInvariantError {
  return new ContentInvariantError(`fields.${fieldNameOf(field)}`, detail, reason, {
    field: field.name,
    ...params,
  });
}

/** A value as it will be stored, or null for a field left empty. */
export function storedFieldValue(field: CustomFieldDefinition, value: unknown): string | null {
  if (isBlank(value)) return null;
  const text = cleaned(field, value);
  if (text !== null && text.length > CUSTOM_FIELD_LIMITS.value) {
    throw fieldRefusal(field, `is longer than ${CUSTOM_FIELD_LIMITS.value} characters`, 'customField.error.valueTooLong', { max: CUSTOM_FIELD_LIMITS.value });
  }
  return text;
}

function cleaned(field: CustomFieldDefinition, value: unknown): string | null {
  const text = typeof value === 'number' ? String(value) : value;
  switch (field.type) {
    case 'boolean':
      if (typeof value !== 'boolean') throw fieldRefusal(field, 'must be true or false', 'content.error.yesNo');
      return String(value);
    case 'integer':
      if (typeof text !== 'string' || !WHOLE.test(text.trim())) {
        throw fieldRefusal(field, 'must be a whole number', 'content.error.wholeNumber');
      }
      return text.trim();
    case 'decimal':
      if (typeof text !== 'string' || !DECIMAL.test(text.trim())) {
        throw fieldRefusal(field, 'must be a number', 'content.error.number');
      }
      return text.trim();
    case 'list.metaobject_reference': {
      if (!Array.isArray(value) || value.some((id) => typeof id !== 'string' || isBlank(id))) {
        throw fieldRefusal(field, 'must be a list of entries', 'customField.error.list');
      }
      const ids = [...new Set(value as string[])];
      if (ids.length > CUSTOM_FIELD_LIMITS.list) {
        throw fieldRefusal(field, `holds at most ${CUSTOM_FIELD_LIMITS.list} entries`, 'customField.error.listTooLong', { max: CUSTOM_FIELD_LIMITS.list });
      }
      return JSON.stringify(ids);
    }
    default:
  }

  if (typeof value !== 'string') throw fieldRefusal(field, 'must be text', 'content.error.text');
  switch (field.type) {
    case 'single_line_text':
      if (/[\r\n]/.test(value)) throw fieldRefusal(field, 'is single-line', 'content.error.oneLine');
      return value;
    case 'rich_text': {
      const { html } = sanitiseRichText(value, 'staffContent');
      return isRichTextBlank(html) ? null : html;
    }
    case 'date':
      if (!isCalendarDate(value)) throw fieldRefusal(field, 'must be a valid date', 'content.error.date');
      return value;
    case 'url':
      if (value.length > CUSTOM_FIELD_LIMITS.url || !isFollowable(value.trim())) {
        throw fieldRefusal(field, 'must be a web address, an email link or a phone link', 'customField.error.url');
      }
      return value.trim();
    default:
      return value;
  }
}

/** A stored value as the API and the forms speak of it. */
export function readFieldValue(type: CustomFieldType, stored: string): unknown {
  if (type === 'integer') return Number(stored);
  if (type === 'boolean') return stored === 'true';
  if (type !== 'list.metaobject_reference') return stored;
  return idsIn(type, stored);
}

/** The entries or the file a stored value points at; none for any other kind. */
export function idsIn(type: CustomFieldType, stored: string | null): readonly string[] {
  if (stored === null) return [];
  if (type === 'file_reference' || type === 'metaobject_reference') return [stored];
  if (!holdsEntries(type)) return [];
  try {
    const list: unknown = JSON.parse(stored);
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** An entry's values with its rich text cleaned, since a theme prints that as it stands. */
export function cleanedEntryValues(
  definition: MetaobjectDefinition,
  values: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const rich = new Set(definition.fields.filter(({ type }) => type === 'rich_text').map(({ key }) => key));
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      rich.has(key) && typeof value === 'string' ? sanitiseRichText(value, 'staffContent').html : value,
    ]),
  );
}
