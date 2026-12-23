/**
 * Content · application/content-type-ports.ts
 * What happens around an entry's save, each part behind a port of its own.
 *
 * Every port has a version that does nothing, so the service is whole without
 * them and each can be built apart from the others.
 * Layer: application.
 */

import { publishesPages, type ContentKind } from '@deservefirst/contracts';

import type { MetaobjectDefinition, MetaobjectEntry } from '../domain';

/** Whose index: a content type's entries, or all posts, pages or blogs of the store. */
export type IndexScope =
  | { readonly kind: 'entry'; readonly typeId: string }
  | { readonly kind: Exclude<ContentKind, 'entry'> };

/**
 * `content_field_values` and `content_references`, kept with the records.
 *
 * Each of these is handed the write it belongs to and makes one transaction of
 * both: what fails leaves the record and the index as they were, together. The
 * write may be run again, so it does nothing but write.
 */
export interface FieldIndex {
  /** Refuses a value another record has in a field whose values must differ. */
  saving<T>(scope: IndexScope, ownerId: string, write: () => Promise<T>): Promise<T>;
  removing(scope: IndexScope, ownerId: string, write: () => Promise<void>): Promise<void>;
  /** A type is made, changed or deleted. Its entries follow, a part at a time. */
  typeChanged<T>(definitionId: string, write: () => Promise<T>): Promise<T>;
}

export const NO_INDEX: FieldIndex = {
  saving: (_scope, _ownerId, write) => write(),
  removing: (_scope, _ownerId, write) => write(),
  typeChanged: (_definitionId, write) => write(),
};

/** `metaobject_entry_revisions`: an entry as it stood at each save. */
export interface EntryHistory {
  record(entry: MetaobjectEntry, reason: 'saved' | 'restored', authorName: string | null): Promise<void>;
}

/** What else in the store answers at `/pages/{address}`: a page, or a translation of one. */
export interface TypeAddresses {
  /** The name of what holds it, for the refusal. Null when it is free. */
  takenBy(address: string, exceptTypeId: string | null): Promise<string | null>;
}

/** The other side of the same question: the addresses content types hold. */
export interface PageAddresses {
  /** The name of the type whose list is at this address, or null. */
  typeAt(address: string): Promise<string | null>;
  typesStarting(prefix: string): Promise<ReadonlySet<string>>;
}

/** Other languages of an entry or a type, told that the words they translate have changed. */
export interface OtherLanguages {
  outdated(owner: 'entry' | 'type', id: string, fields: readonly string[]): Promise<void>;
}

export interface EntryExtras {
  readonly index: FieldIndex;
  readonly history: EntryHistory;
  readonly addresses: TypeAddresses;
  readonly languages: OtherLanguages;
  readonly now: () => Date;
}

const nothing = async (): Promise<void> => {};

export const NO_EXTRAS: EntryExtras = {
  index: NO_INDEX,
  history: { record: nothing },
  addresses: { takenBy: async () => null },
  languages: { outdated: nothing },
  now: () => new Date(),
};

/** What every `content.entry.*` event carries. */
export const entryIdentity = (definition: MetaobjectDefinition, entry: MetaobjectEntry) => ({
  entryId: entry.id,
  handle: entry.handle,
  definitionId: definition.id,
  type: definition.type,
  address: definition.settings.address,
  hasPages: publishesPages(definition.settings),
  status: entry.status,
});

/** What every `content.definition.*` event carries. */
export const typeIdentity = (definition: MetaobjectDefinition) => ({
  definitionId: definition.id,
  type: definition.type,
  address: definition.settings.address,
});
