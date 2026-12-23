/**
 * Contracts · field-rules.ts
 * What a merchant may ask of a field beyond its kind, and of which kinds.
 *
 * Shared so that the screen offers a rule only where the API will hold values
 * to it, and the form can explain it before somebody breaks it.
 * Layer: contracts (pure).
 */

import { isListKind, itemKind } from './field-index';
import type { ReferenceKind } from './field-values';

export const FILE_KINDS = ['image', 'video', 'audio', 'document'] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export interface FieldRules {
  /** Smallest and largest: a number, or a date as it is stored. For a rating, the ends of its scale. */
  readonly min?: number | string;
  readonly max?: number | string;
  readonly minLength?: number;
  readonly maxLength?: number;
  /** Found anywhere in the text; `^` and `$` hold it to all of it. */
  readonly pattern?: string;
  readonly choices?: readonly string[];
  /** Digits after the point. */
  readonly precision?: number;
  readonly fileKinds?: readonly FileKind[];
  /** `example.com` also allows `www.example.com`. */
  readonly hosts?: readonly string[];
  /** How many values a list holds, when it holds any. */
  readonly listMin?: number;
  readonly listMax?: number;
  /** What a mixed field may point at, and of which content types. Absent means all. */
  readonly kinds?: readonly ReferenceKind[];
  readonly contentTypeIds?: readonly string[];
}
export type FieldRuleName = keyof FieldRules;

export const FIELD_RULE_LIMITS = {
  choices: 128,
  /** One choice. */
  choice: 255,
  pattern: 200,
  precision: 9,
  hosts: 50,
  contentTypes: 50,
} as const;

export const RATING_SCALE = { min: 1, max: 5 } as const;

const TEXT = ['minLength', 'maxLength', 'pattern'] as const;
const BY_KIND: Readonly<Record<string, readonly FieldRuleName[]>> = {
  single_line_text: [...TEXT, 'choices'],
  multi_line_text: TEXT,
  integer: ['min', 'max', 'choices'],
  decimal: ['min', 'max', 'precision', 'choices'],
  rating: ['min', 'max'],
  date: ['min', 'max'],
  date_time: ['min', 'max'],
  url: ['hosts'],
  link: ['hosts'],
  file_reference: ['fileKinds'],
  mixed_reference: ['kinds', 'contentTypeIds', 'fileKinds'],
};

/** The rules a kind can have, in the order a screen asks for them. A list's hold for each value in it. */
export const rulesFor = (type: string): readonly FieldRuleName[] => [
  ...(Object.hasOwn(BY_KIND, itemKind(type)) ? BY_KIND[itemKind(type)]! : []),
  ...(isListKind(type) ? (['listMin', 'listMax'] as const) : []),
];

/** What a file counts as, by its type. */
export const fileKindOf = (mimeType: string): FileKind => {
  const [group] = mimeType.split('/');
  return group === 'image' || group === 'video' || group === 'audio' ? group : 'document';
};
