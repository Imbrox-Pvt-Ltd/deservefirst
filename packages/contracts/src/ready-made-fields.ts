/**
 * Contracts · ready-made-fields.ts
 * Content types and fields a merchant can add in one step.
 *
 * Only the keys and kinds are here: themes are written against them. Names are
 * the merchant's own data, so the screen writes them in the language of whoever
 * adds the type, and after that it is a type like any other.
 * Layer: contracts (pure).
 */

import type { ContentTypeSettings } from './content-types';
import type { CustomFieldType, FieldOwner } from './custom-fields';
import type { FieldRules } from './field-rules';

export interface ReadyMadeField {
  readonly key: string;
  readonly type: CustomFieldType;
  readonly required?: true;
  readonly rules?: FieldRules;
}

export interface ReadyMadeType {
  readonly type: string;
  readonly fields: readonly ReadyMadeField[];
  readonly displayNameKey: string;
  readonly settings: Partial<ContentTypeSettings>;
}

const name: ReadyMadeField = { key: 'name', type: 'single_line_text', required: true, rules: { maxLength: 255 } };
const photo: ReadyMadeField = { key: 'photo', type: 'file_reference', rules: { fileKinds: ['image'] } };
const summary: ReadyMadeField = { key: 'summary', type: 'multi_line_text', rules: { maxLength: 500 } };
const link: ReadyMadeField = { key: 'link', type: 'link' };
const minutes: FieldRules = { min: 0 };

export const READY_MADE_TYPES: readonly ReadyMadeType[] = [
  {
    type: 'recipe',
    fields: [
      name, photo, summary,
      { key: 'prep_minutes', type: 'integer', rules: minutes },
      { key: 'cook_minutes', type: 'integer', rules: minutes },
      { key: 'servings', type: 'integer', rules: { min: 1 } },
      { key: 'ingredients', type: 'list.single_line_text' },
      { key: 'steps', type: 'rich_text' },
    ],
    displayNameKey: 'name',
    settings: { seoTitleKey: 'name', seoDescriptionKey: 'summary', thumbnailKey: 'photo' },
  },
  {
    type: 'project',
    fields: [
      name, photo, summary,
      { key: 'description', type: 'rich_text' },
      { key: 'client', type: 'single_line_text' },
      { key: 'completed_on', type: 'date' },
      link,
    ],
    displayNameKey: 'name',
    settings: { seoTitleKey: 'name', seoDescriptionKey: 'summary', thumbnailKey: 'photo' },
  },
  {
    type: 'event',
    fields: [
      name, photo,
      { key: 'starts_at', type: 'date_time', required: true },
      { key: 'ends_at', type: 'date_time' },
      { key: 'location', type: 'single_line_text' },
      { key: 'description', type: 'rich_text' },
      link,
    ],
    displayNameKey: 'name',
    settings: { seoTitleKey: 'name', seoDescriptionKey: 'description', thumbnailKey: 'photo' },
  },
  {
    type: 'author',
    fields: [name, photo, { key: 'role', type: 'single_line_text' }, { key: 'bio', type: 'rich_text' }, link],
    displayNameKey: 'name',
    settings: { seoTitleKey: 'name', seoDescriptionKey: 'bio', thumbnailKey: 'photo' },
  },
  {
    type: 'faq',
    fields: [
      { key: 'question', type: 'single_line_text', required: true },
      { key: 'answer', type: 'rich_text', required: true },
    ],
    displayNameKey: 'question',
    settings: { seoTitleKey: 'question', seoDescriptionKey: 'answer' },
  },
  {
    type: 'testimonial',
    fields: [
      name,
      { key: 'quote', type: 'multi_line_text', required: true },
      photo,
      { key: 'role', type: 'single_line_text' },
      { key: 'rating', type: 'rating', rules: { min: 1, max: 5 } },
    ],
    displayNameKey: 'name',
    settings: { seoTitleKey: 'name', seoDescriptionKey: 'quote', thumbnailKey: 'photo' },
  },
];

/** Fields for one kind of record, all under the usual namespace. */
export const READY_MADE_FIELDS: Readonly<Record<FieldOwner, readonly ReadyMadeField[]>> = {
  article: [
    { key: 'subtitle', type: 'single_line_text', rules: { maxLength: 255 } },
    { key: 'reading_time', type: 'integer', rules: { min: 1 } },
    { key: 'sources', type: 'list.link' },
  ],
  page: [],
  blog: [],
  shop: [],
};

/** `recipe`, or `recipe_2` where a type of that name is already there. Theirs is never touched. */
export function freeTypeName(wanted: string, taken: readonly string[]): string {
  if (!taken.includes(wanted)) return wanted;
  let at = 2;
  while (taken.includes(`${wanted}_${at}`)) at += 1;
  return `${wanted}_${at}`;
}
