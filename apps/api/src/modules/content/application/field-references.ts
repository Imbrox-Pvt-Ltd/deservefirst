/**
 * Content · application/field-references.ts
 * What a field may point at: records of this store, of the kinds it takes.
 *
 * Asked the same way for an entry's field and for a post's. Another store's
 * record, a deleted one and a mistyped id all get one answer, so nothing is
 * learned by guessing.
 * Layer: application.
 */

import {
  FILE_KINDS, REFERENCE_KINDS, fileKindOf, holdsEntries,
  type CustomFieldType, type FieldReference, type FieldRules, type ReferenceKind,
} from '@deservefirst/contracts';

import type { ContentRefusal } from '../domain';

/** The records that are named by their title rather than chosen from a type. */
export type RecordKind = Extract<ReferenceKind, 'page' | 'article' | 'blog'>;

/** What a chosen page, post or blog is called, for whoever looks at the form. */
export interface RecordLabel {
  readonly kind: RecordKind;
  readonly id: string;
  readonly name: string;
  readonly status: 'draft' | 'published';
}

/** Each answers for the open store only. */
export interface ReferenceLookups {
  readonly entries: (ids: readonly string[]) => Promise<readonly { readonly id: string; readonly contentTypeId: string }[]>;
  readonly file: (id: string) => Promise<{ readonly mimeType: string } | null>;
  readonly records?: (kind: RecordKind, ids: readonly string[]) => Promise<readonly RecordLabel[]>;
}

export interface PointingField {
  readonly type: CustomFieldType;
  readonly contentTypeId?: string | null;
  readonly rules?: FieldRules;
}

export interface ReferenceProblem {
  readonly reason: ContentRefusal;
  readonly detail: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

const UNKNOWN: ReferenceProblem = {
  reason: 'metaobject.reference.unknown',
  detail: 'links to something this store does not have',
};

/** The first thing wrong with these references, or null when the field may hold them all. */
export async function referenceProblem(
  field: PointingField,
  references: readonly FieldReference[],
  look: ReferenceLookups,
  canSeeFiles = true,
): Promise<ReferenceProblem | null> {
  for (const kind of REFERENCE_KINDS) {
    const ids = [...new Set(references.filter((one) => one.kind === kind).map(({ id }) => id))];
    if (ids.length === 0) continue;

    if (kind === 'entry') {
      const types = holdsEntries(field.type)
        ? field.contentTypeId ? [field.contentTypeId] : null
        : field.rules?.contentTypeIds?.length ? field.rules.contentTypeIds : null;
      const here = (await look.entries(ids)).filter(({ contentTypeId }) => types === null || types.includes(contentTypeId));
      if (here.length < ids.length) return UNKNOWN;
    } else if (kind === 'file') {
      const files = canSeeFiles ? await Promise.all(ids.map(look.file)) : [];
      const found = files.filter((file) => file !== null);
      if (found.length < ids.length) return UNKNOWN;
      const taken = field.rules?.fileKinds?.length ? field.rules.fileKinds : FILE_KINDS;
      if (found.some((file) => !taken.includes(fileKindOf(file.mimeType)))) {
        return { reason: 'fieldRule.value.fileKinds', detail: 'does not take a file of that kind' };
      }
    } else {
      const here = (await look.records?.(kind, ids)) ?? [];
      if (new Set(here.map(({ id }) => id)).size < ids.length) return UNKNOWN;
    }
  }
  return null;
}

const same = (a: FieldReference) => `${a.kind}:${a.id}`;

/** What is in `after` and not in `before`: only a new reference has to exist. */
export function addedReferences(
  before: readonly FieldReference[],
  after: readonly FieldReference[],
): readonly FieldReference[] {
  const held = new Set(before.map(same));
  return after.filter((one) => !held.has(same(one)));
}
