/**
 * Storefront · domain/entry-structured-data.ts
 * What a search engine is told an entry is.
 *
 * Only the ready-made types say more than "a web page", and only while their
 * fields still hold what they were made to hold: a merchant may change either.
 * Nothing is invented for a field left empty. A testimonial says nothing of its
 * rating: a store's own words about itself are not a review of it.
 * Layer: domain (pure).
 */

import { storeTimeFrom } from '@deservefirst/contracts';

import type { MetafieldRow } from './drops/media';
import { plainText } from './plain-text';
import { safeUrl } from './safe-url';
import { webPageJsonLd } from './structured-data';

export interface EntryFacts {
  /** The key of its content type. */
  readonly type: string;
  readonly name: string;
  readonly fields: Readonly<Record<string, MetafieldRow>>;
  readonly publishedAt: string | null;
  readonly updatedAt: string | null;
  /** The store's own, which the time of an event is said in. */
  readonly timeZone: string;
}

export interface EntryPageFacts extends EntryFacts {
  readonly url: string;
  readonly description: string;
  readonly image: string | null;
  readonly locale: string;
}

const LONGEST = 5000;

/** Reads the fields a type was made with. One of another kind counts as missing. */
function reading(fields: EntryFacts['fields']) {
  const held = (key: string, kinds: readonly string[]): unknown => {
    const field = Object.hasOwn(fields, key) ? fields[key] : undefined;
    return field && kinds.includes(field.type) ? field.value : null;
  };
  const words = (key: string): string | null => {
    const value = held(key, ['single_line_text_field', 'multi_line_text_field', 'rich_text_field']);
    if (typeof value !== 'string') return null;
    // Only rich text holds markup. A `<` in any other is what somebody typed.
    const said = fields[key]!.type === 'rich_text_field' ? plainText(value) : value.replace(/\s+/g, ' ').trim();
    return said.slice(0, LONGEST) || null;
  };
  return {
    words,
    number: (key: string): number | null => {
      const value = held(key, ['number_integer']);
      const number = value === null || value === '' ? NaN : Number(value);
      return Number.isFinite(number) && number >= 0 ? number : null;
    },
    lines: (key: string): readonly string[] => {
      const value = held(key, ['list.single_line_text_field']);
      return Array.isArray(value) ? value.filter((line): line is string => typeof line === 'string' && line.trim() !== '') : [];
    },
    moment: (key: string): string | null => {
      const value = held(key, ['date_time']);
      return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;
    },
    address: (key: string): string | null => {
      const value = held(key, ['link']);
      const url = typeof value === 'object' && value !== null ? (value as { url?: unknown }).url : null;
      const safe = typeof url === 'string' ? safeUrl(url) : null;
      return safe && /^https?:/i.test(safe) ? safe : null;
    },
  };
}

/** `2026-12-23T19:00:00+01:00`: the hour on the store's wall, and how far that is from UTC. */
function inStoreTime(iso: string, timeZone: string): string {
  const wall = storeTimeFrom(iso, timeZone);
  const away = Math.round((Date.parse(`${wall}Z`) - Math.floor(Date.parse(iso) / 60_000) * 60_000) / 60_000);
  const [hours, minutes] = [Math.floor(Math.abs(away) / 60), Math.abs(away) % 60].map((part) => String(part).padStart(2, '0'));
  return `${wall}:00${away < 0 ? '-' : '+'}${hours}:${minutes}`;
}

const minutes = (count: number | null): string | null => (count ? `PT${count}M` : null);

/** Drops whatever has nothing to say, so no engine reads an empty claim. */
const told = (facts: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(facts).filter(([, value]) => value !== null && value !== undefined && !(Array.isArray(value) && value.length === 0)),
  );

function detailsOf(entry: EntryPageFacts): Record<string, unknown> | null {
  const { words, number, lines, moment, address } = reading(entry.fields);
  // Adding a type a second time calls it `recipe_2`.
  switch (entry.type.replace(/_\d+$/, '')) {
    case 'recipe': {
      const recipeIngredient = lines('ingredients');
      const recipeInstructions = words('steps');
      if (recipeIngredient.length === 0 && recipeInstructions === null) return null;
      return {
        '@type': 'Recipe',
        prepTime: minutes(number('prep_minutes')),
        cookTime: minutes(number('cook_minutes')),
        recipeYield: number('servings') || null,
        recipeIngredient,
        recipeInstructions,
        datePublished: entry.publishedAt,
      };
    }
    case 'event': {
      const startsAt = moment('starts_at');
      if (startsAt === null) return null;
      const endsAt = moment('ends_at');
      const place = words('location');
      return {
        '@type': 'Event',
        startDate: inStoreTime(startsAt, entry.timeZone),
        endDate: endsAt && inStoreTime(endsAt, entry.timeZone),
        location: place && { '@type': 'Place', name: place },
      };
    }
    case 'faq': {
      const name = words('question');
      const text = words('answer');
      if (name === null || text === null) return null;
      return {
        '@type': 'FAQPage',
        description: null,
        mainEntity: [{ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } }],
      };
    }
    case 'author':
      if (words('name') === null) return null;
      return { '@type': 'Person', jobTitle: words('role'), sameAs: address('link') };
    default:
      return null;
  }
}

export function entryJsonLd(entry: EntryPageFacts): Record<string, unknown> {
  const details = detailsOf(entry);
  if (details === null) return webPageJsonLd({ title: entry.name, url: entry.url, description: entry.description });
  return told({
    '@context': 'https://schema.org/',
    name: entry.name,
    url: entry.url,
    description: entry.description || null,
    image: entry.image,
    ...details,
  });
}
