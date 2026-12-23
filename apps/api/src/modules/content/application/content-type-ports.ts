/**
 * Content · application/content-type-ports.ts
 * What happens around an entry's save, each part behind a port of its own.
 *
 * Every port has a version that does nothing, so the service is whole without
 * them and each can be built apart from the others.
 * Layer: application.
 */

import type { ContentKind } from '@deservefirst/contracts';

import type { MetaobjectDefinition, MetaobjectEntry } from '../domain';

/** One value as its field describes it, whoever holds it. */
export interface IndexedField {
  /** A post field's id, or `entryFieldKey(type, key)`. */
  readonly fieldKey: string;
  readonly type: string;
  readonly value: unknown;
  readonly filterable: boolean;
  readonly uniqueValues: boolean;
}

/**
 * `content_field_values` and `content_references`, kept with the records.
 *
 * `saving` is handed the record's own write, so that a value somebody else has
 * in a unique field is refused before anything is stored, and a write that
 * fails leaves the index as it was.
 */
export interface FieldIndex {
  saving<T>(
    owner: { readonly kind: ContentKind; readonly id: string },
    fields: readonly IndexedField[],
    write: () => Promise<T>,
  ): Promise<T>;
  clear(ownerIds: readonly string[]): Promise<void>;
  /** The type changed or is gone, so what is kept of its entries is stale. */
  typeChanged(definitionId: string): Promise<void>;
}

/** `metaobject_entry_revisions`: an entry as it stood at each save. */
export interface EntryHistory {
  record(entry: MetaobjectEntry, reason: 'saved' | 'restored', authorName: string | null): Promise<void>;
}

/** What else in the store answers at `/pages/{address}`: a page, or a translation of one. */
export interface TypeAddresses {
  /** The name of what holds it, for the refusal. Null when it is free. */
  takenBy(address: string, exceptTypeId: string | null): Promise<string | null>;
}

export interface EntryExtras {
  readonly index: FieldIndex;
  readonly history: EntryHistory;
  readonly addresses: TypeAddresses;
  readonly now: () => Date;
}

const nothing = async (): Promise<void> => {};

export const NO_EXTRAS: EntryExtras = {
  index: { saving: (_owner, _fields, write) => write(), clear: nothing, typeChanged: nothing },
  history: { record: nothing },
  addresses: { takenBy: async () => null },
  now: () => new Date(),
};

/** What every `content.entry.*` event carries. */
export const entryIdentity = (definition: MetaobjectDefinition, entry: MetaobjectEntry) => ({
  entryId: entry.id,
  handle: entry.handle,
  definitionId: definition.id,
  type: definition.type,
  address: definition.settings.address,
  status: entry.status,
});
