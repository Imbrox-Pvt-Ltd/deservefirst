/**
 * Storefront · domain/drops/field-values.ts
 * A field's stored value as the object a theme reads.
 *
 * Most kinds are read as they are stored. A colour, a rating and a link have
 * parts, and each still prints as something sensible when it is printed whole.
 * One that holds something else than its kind says is nothing at all.
 * Layer: domain (pure).
 */

import { ColorValue } from '../color-value';
import { safeUrl } from '../safe-url';
import { storeMoment } from '../store-moment';
import { defineDrop, dropList, type DropContext } from './define';

export const partsOf = (value: unknown): Readonly<Record<string, unknown>> | null => {
  let held = value;
  if (typeof held === 'string') {
    try {
      held = JSON.parse(held);
    } catch {
      return null;
    }
  }
  return held !== null && typeof held === 'object' && !Array.isArray(held) ? (held as Record<string, unknown>) : null;
};

const numberIn = (value: unknown): number | null =>
  value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);

/** The same object, printing as this text when a theme prints it whole. */
export const printsAs = <T extends object>(drop: T, text: string): T =>
  new Proxy(drop, { get: (target, key) => (key === 'toString' ? () => text : Reflect.get(target, key)) });

interface RatingRow {
  readonly rating: number;
  readonly min: number | null;
  readonly max: number | null;
}

export const ratingDrop = defineDrop<RatingRow>('rating', {
  rating: (row) => row.rating,
  scale_min: (row) => row.min,
  scale_max: (row) => row.max,
});

/** The same rule as when it was saved, for what was saved before the rule: `//host` leaves the store. */
const addressOf = (value: unknown): string => {
  const url = typeof value === 'string' ? safeUrl(value) : '';
  return /^\/[/\\]/.test(url) ? '' : url;
};

interface LinkRow {
  readonly text: string;
  readonly url: string;
}

/** Ours: the reference does not say what a theme reads from a link. */
export const fieldLinkDrop = defineDrop<LinkRow>('field_link', {
  text: (link) => link.text,
  url: (link) => link.url,
});

function ratingOf(value: unknown, context: DropContext): unknown {
  const parts = partsOf(value);
  const rating = numberIn(parts ? parts.value : value);
  if (rating === null) return null;
  return printsAs(
    ratingDrop({ rating, min: numberIn(parts?.scale_min), max: numberIn(parts?.scale_max) }, context),
    String(rating),
  );
}

function linkOf(value: unknown, context: DropContext): unknown {
  const parts = partsOf(value);
  const url = addressOf(parts?.url);
  if (url === '') return null;
  const text = typeof parts?.text === 'string' && parts.text.trim() !== '' ? parts.text : url;
  return printsAs(fieldLinkDrop({ text, url }, context), url);
}

const READERS: Readonly<Record<string, (value: unknown, context: DropContext) => unknown>> = {
  color: (value) => ColorValue.from(value),
  rating: ratingOf,
  link: linkOf,
  url: addressOf,
  // One stored without a zone is UTC, not whatever the server is set to.
  date_time: (value, { timeZone }) =>
    storeMoment(/(?:z|[+-]\d{2}:?\d{2})$/i.test(String(value)) ? value : `${String(value)}Z`, timeZone),
};

/** What `field.value` is. */
export function fieldValue(type: string, value: unknown, context: DropContext): unknown {
  if (value === null || value === undefined) return value;
  const list = type.startsWith('list.');
  const read = READERS[list ? type.slice('list.'.length) : type];
  if (!list) return read ? read(value, context) : value;
  if (!Array.isArray(value)) return [];
  const held = read ? value.map((one) => read(one, context)).filter((one) => one !== null && one !== '') : value;
  // `count` is what themes ask a list for, beside the array's own size.
  return dropList(
    (one: { readonly held: unknown }) => one.held as Record<string, unknown>,
    held.map((one) => ({ held: one })),
    context,
  );
}
