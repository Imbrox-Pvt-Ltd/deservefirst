/**
 * Web · lib/kept-words.ts
 * What a kept value is called and says, for text that is not put back.
 *
 * Every value a form keeps has a name and words here, also a tick, a picture or
 * a list, so that none is held back in silence. The labels are typed by the
 * form: a part added to one does not compile until it has a name.
 * Layer: web/lib (pure).
 */

import { referencesIn } from '@deservefirst/contracts';
import type { Translator } from '@deservefirst/ui';

import type { ListingForm, VisibilityValue } from './content-admin';
import { fieldLines, type EntryNames } from './custom-field-form';

export interface KeptWords {
  readonly label: string;
  /** Empty only for a field that was emptied. */
  readonly text: string;
}
export type TellKept = (name: string, value: unknown) => KeptWords;

export const LISTING = 'listing.';

/** The parts of a form that have one label each. The others are kept piece by piece. */
export type KeptLabels<F> = Readonly<Record<Exclude<keyof F, 'fields' | 'values' | 'listing'>, string>>;

const LISTING_LABELS: Readonly<Record<keyof ListingForm, string>> = {
  title: 'page.seo.pageTitle',
  description: 'page.seo.metaDescription',
  canonicalUrl: 'page.seo.canonical',
  noIndex: 'page.seo.noIndex',
  noFollow: 'page.seo.noFollow',
};

/** Any value in words. What has none of its own is written out, never left out. */
export function wordsOf(value: unknown, t: Translator): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return t(value ? 'common.yes' : 'common.no');
  if (Array.isArray(value)) return value.map((item) => wordsOf(item, t)).filter(Boolean).join(', ');
  if (typeof value === 'object') return Object.values(value).map((item) => wordsOf(item, t)).filter(Boolean).join(' ');
  return String(value);
}

const stateWords = (visible: string, hidden: string) => (value: unknown, t: Translator): string => {
  const { state, at } = value as VisibilityValue;
  const word = t(state === 'visible' ? visible : hidden);
  return at ? `${word} (${at.replace('T', ' ')})` : word;
};
/** Visible or hidden, and the store's date with it. */
export const visibilityWords = stateWords('page.visibility.visible', 'page.visibility.hidden');
/** The same of an entry, which is active or a draft. */
export const entryStatusWords = stateWords('metaobject.status.published', 'metaobject.status.draft');

/** A form's own parts, and the lines of its search listing. */
export function tellForm<F>(
  t: Translator,
  labels: KeptLabels<F>,
  texts: Partial<Record<keyof F, (value: never) => string>> = {},
): TellKept {
  return (name, value) => {
    const line = name.startsWith(LISTING) ? LISTING_LABELS[name.slice(LISTING.length) as keyof ListingForm] : undefined;
    const key = line ?? (labels as Readonly<Record<string, string>>)[name];
    const own = (texts as Readonly<Record<string, ((value: unknown) => string) | undefined>>)[name];
    // A part this version of the form does not have any more still has its words.
    return { label: key ? t(key) : name, text: own && value ? own(value) : wordsOf(value, t) };
  };
}

/** A store's own field, by its name; what it points at by name too, or by id until that is read. */
export function tellField(
  t: Translator,
  field: { readonly name: string; readonly type: string } | undefined,
  key: string,
  value: unknown,
  names: EntryNames,
  moment: (iso: string) => string,
): KeptWords {
  if (!field) return { label: key, text: wordsOf(value, t) };
  if (field.type === 'rich_text') return { label: field.name, text: wordsOf(value, t) };
  const known = new Set([...names.entries, ...(names.records ?? []), ...names.files].map(({ id }) => id));
  const unread = referencesIn(field.type, value)
    .filter(({ id }) => !known.has(id))
    .map(({ id }) => ({ id, name: id, status: 'published' as const }));
  const [line = ''] = fieldLines(
    {
      ...names,
      entries: [...names.entries, ...unread],
      definitions: [{ namespace: '', key: '', name: '', type: field.type } as never],
    },
    { '.': value },
    { yes: t('common.yes'), no: t('common.no'), missing: '', moment },
  );
  return { label: field.name, text: line.replace(/^: /, '') || wordsOf(value, t) };
}
