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
  RATING_SCALE,
  isListKind,
  isReferenceKind,
  isRichTextBlank,
  itemKind,
  pointsAt,
  sanitiseRichText,
  type CustomFieldDefinition,
  type CustomFieldType,
} from '@deservefirst/contracts';

import { inTurns, patternTime, type PatternTime } from '../../../core/entity-toolkit';
import { calendarDate, instantOf } from './field-dates';
import { assertKeepsRules, assertListLength } from './field-rules';
import { isFollowable } from './followable-url';
import { valueRefusal, type ValueTarget } from './value-refusal';

/** `namespace.key`, the name a value travels under. */
export const fieldNameOf = (field: Pick<CustomFieldDefinition, 'namespace' | 'key'>): string =>
  `${field.namespace}.${field.key}`;

const WHOLE = /^-?\d{1,15}$/;
const DECIMAL = /^-?\d{1,20}(\.\d{1,20})?$/;
const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/;

const isBlank = (value: unknown): boolean =>
  value === null ||
  value === undefined ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0);

export const fieldTarget = (field: CustomFieldDefinition): ValueTarget => ({
  name: field.name,
  type: field.type,
  pointer: `fields.${fieldNameOf(field)}`,
  rules: field.rules,
});

/** What everything checked in one save shares. */
export interface ValueCheck {
  readonly time: PatternTime;
  /** Asked between fields, so that a save of many long texts does not hold everybody up. */
  readonly turn: () => Promise<void>;
}

export const valueCheck = (): ValueCheck => ({ time: patternTime(), turn: inTurns() });

/** Kinds kept as JSON: a list, and one value of several parts. */
const isStructured = (type: CustomFieldType): boolean =>
  isListKind(type) || type === 'rating' || type === 'link' || type === 'mixed_reference';

/** A value as it will be stored, or null for one left empty. */
export function checkedValue(target: ValueTarget, value: unknown, check: ValueCheck = valueCheck()): string | null {
  if (isBlank(value)) return null;
  const held = isListKind(target.type) ? checkedList(target, value, check) : checkedItem(target, value, check);
  if (held === null) return null;
  const text = isStructured(target.type) ? JSON.stringify(held) : String(held);
  if (text.length > CUSTOM_FIELD_LIMITS.value) {
    throw valueRefusal(target, `is longer than ${CUSTOM_FIELD_LIMITS.value} characters`, 'customField.error.valueTooLong', { max: CUSTOM_FIELD_LIMITS.value });
  }
  return text;
}

export const storedFieldValue = (field: CustomFieldDefinition, value: unknown, check?: ValueCheck): string | null =>
  checkedValue(fieldTarget(field), value, check);

function checkedList(target: ValueTarget, value: unknown, check: ValueCheck): readonly unknown[] | null {
  if (!Array.isArray(value)) throw valueRefusal(target, 'must be a list', 'customField.error.list');
  // Counted before anything in it is looked at.
  if (value.length > CUSTOM_FIELD_LIMITS.list) {
    throw valueRefusal(target, `holds at most ${CUSTOM_FIELD_LIMITS.list} values`, 'customField.error.listTooLong', { max: CUSTOM_FIELD_LIMITS.list });
  }
  const items = value.flatMap((item, at) => {
    const held = isBlank(item) ? null : checkedItem({ ...target, name: `${target.name} (${at + 1})` }, item, check);
    return held === null ? [] : [held];
  });
  // Naming a record twice says nothing; the same text or number twice may be meant.
  const kept = pointsAt(target.type) === null
    ? items
    : [...new Map(items.map((item) => [JSON.stringify(item), item])).values()];
  assertListLength(target, kept.length);
  return kept.length === 0 ? null : kept;
}

function checkedItem(target: ValueTarget, value: unknown, check: ValueCheck): unknown {
  const held = cleaned(target, value);
  if (held !== null) assertKeepsRules(target, held, check.time);
  return held;
}

const partsOf = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** One value of its kind, or null for one that turns out to hold nothing. */
function cleaned(field: ValueTarget, value: unknown): unknown {
  const text = typeof value === 'number' ? String(value) : value;
  const kind = itemKind(field.type);
  switch (kind) {
    case 'boolean':
      if (typeof value !== 'boolean') throw valueRefusal(field, 'must be true or false', 'content.error.yesNo');
      return value;
    case 'integer':
      if (typeof text !== 'string' || !WHOLE.test(text.trim())) {
        throw valueRefusal(field, 'must be a whole number', 'content.error.wholeNumber');
      }
      return Number(text);
    case 'decimal':
      if (typeof text !== 'string' || !DECIMAL.test(text.trim())) {
        throw valueRefusal(field, 'must be a number', 'content.error.number');
      }
      return text.trim();
    case 'rating': {
      const given = typeof value === 'object' ? partsOf(value).value : value;
      const amount = typeof given === 'number' ? String(given) : given;
      const low = Number(field.rules?.min ?? RATING_SCALE.min);
      const high = Number(field.rules?.max ?? RATING_SCALE.max);
      if (typeof amount !== 'string' || !DECIMAL.test(amount.trim()) || Number(amount) < low || Number(amount) > high) {
        throw valueRefusal(field, `must be from ${low} to ${high}`, 'customField.error.rating', { min: low, max: high });
      }
      // The scale is the field's, whatever was sent with the value.
      return { value: Number(amount), scale_min: low, scale_max: high };
    }
    case 'link': {
      const { text: words, url } = partsOf(value);
      // Only the two empty parts of a link are an empty link; anything else sent here is a mistake.
      if (typeof value === 'object' && isBlank(words) && isBlank(url)) return null;
      if (typeof url !== 'string' || !isFollowable(url.trim()) || url.length > CUSTOM_FIELD_LIMITS.url) {
        throw valueRefusal(field, 'needs a web address, an email or phone link, or an address in this store', 'customField.error.url');
      }
      if (!isBlank(words) && (typeof words !== 'string' || /[\r\n]/.test(words))) {
        throw valueRefusal(field, 'is single-line', 'content.error.oneLine');
      }
      return { text: typeof words === 'string' ? words.trim() : '', url: url.trim() };
    }
    case 'mixed_reference': {
      const { kind: target, id } = partsOf(value);
      if (!isReferenceKind(target) || typeof id !== 'string' || isBlank(id)) {
        throw valueRefusal(field, 'must say what it points at', 'customField.error.reference');
      }
      return { kind: target, id };
    }
    default:
  }

  if (typeof value !== 'string') throw valueRefusal(field, 'must be text', 'content.error.text');
  switch (kind) {
    case 'single_line_text':
      if (/[\r\n]/.test(value)) throw valueRefusal(field, 'is single-line', 'content.error.oneLine');
      return value;
    case 'rich_text': {
      const { html } = sanitiseRichText(value, 'staffContent');
      return isRichTextBlank(html) ? null : html;
    }
    case 'date':
    case 'date_time': {
      const date = kind === 'date' ? calendarDate(value) : instantOf(value);
      if (date === null) {
        throw kind === 'date'
          ? valueRefusal(field, 'must be a valid date', 'content.error.date')
          : valueRefusal(field, 'must be a date and time with its offset from UTC', 'customField.error.moment');
      }
      return date;
    }
    case 'color': {
      const color = value.trim().toLowerCase();
      if (!COLOR.test(color)) throw valueRefusal(field, 'must be a colour such as #1a2b3c', 'customField.error.color');
      return color.length === 7 ? color : `#${[...color.slice(1)].map((digit) => digit + digit).join('')}`;
    }
    case 'url':
      if (value.length > CUSTOM_FIELD_LIMITS.url || !isFollowable(value.trim())) {
        throw valueRefusal(field, 'must be a web address, an email or phone link, or an address in this store', 'customField.error.url');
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
  if (!isStructured(type)) return stored;
  try {
    const held: unknown = JSON.parse(stored);
    return isListKind(type) && !Array.isArray(held) ? [] : held;
  } catch {
    return isListKind(type) ? [] : null;
  }
}
