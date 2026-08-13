/**
 * Catalog · application/collection-service.ts
 * Use-cases for the Collection aggregate. Rule changes are validated before they
 * are stored, so an automated collection can never hold a rule the engine would
 * refuse to evaluate.
 * Layer: application.
 */

import { type Connection, type ListQuery, type StoreId } from '@deservefirst/contracts';

import {
  markTranslationsOutdated,
  readSeo,
  readTranslations,
  writeSeo,
  writeTranslations,
  type EntityTranslations,
  type SeoFields,
  type SeoPort,
  type StoreLocalesPort,
  type TranslationPort,
  type TranslationSubject,
} from '../../../core/entity-toolkit';
import { collectionResource } from '../contracts';
import {
  assertCollectionValid,
  type Collection,
  CollectionInvariantError,
  type Condition,
  type ConditionMatch,
} from '../domain';
import type { ToolkitPorts } from './product-service';

export interface CollectionRepository {
  findById(id: string): Promise<Collection | null>;
  /** Optional so existing test doubles keep working; `byName` falls back to a scan. */
  findByHandle?(handle: string): Promise<Collection | null>;
  takenHandles(prefix: string): Promise<ReadonlySet<string>>;
  list(query: ListQuery): Promise<Connection<Collection>>;
  insert(collection: Collection): Promise<Collection>;
  update(collection: Collection, expectedVersion: number): Promise<Collection>;
  softDelete(id: string): Promise<void>;
  /** This collection's fields in the store's other languages (**B53-005**). */
  translations?: TranslationPort;
}

/**
 * The fields a Collection may be translated in, taken from the resource that
 * already says so (**B53-005**).
 *
 * Derived rather than listed a second time, for the reason the product's is:
 * `collections_translations` is provisioned from the manifest, and a field this
 * accepted but the manifest did not declare would be stored in a table whose
 * existence depends on the other list.
 *
 * **`handle` is excluded until its language has all three parts** (**B57-004**).
 * The entity declares it translatable and the panel offered it from Batch 52,
 * which meant a merchant could type an address the storefront never served —
 * a field that stored text nothing read. Products have the full §37.6 slice
 * now (router, redirect, canonical); this entity does not, so it stops
 * offering the field rather than pretending. It comes back with its router.
 */
export const COLLECTION_TRANSLATABLE_FIELDS: readonly string[] = collectionResource.fields
  .filter((field) => field.translatable && field.name !== 'handle')
  .map((field) => field.name);

export class CollectionNotFoundError extends Error {
  readonly status = 404;
  constructor(readonly id: string) {
    super(`No collection with id "${id}" in this store.`);
    this.name = 'CollectionNotFoundError';
  }
}

export class CollectionService {
  constructor(
    private readonly repository: CollectionRepository,
    private readonly toolkit: ToolkitPorts,
    private readonly storeId: StoreId,
    /**
     * Where this collection's search listing lives (**B42-003**).
     *
     * `Collection` has declared `seo: true` since it was written, so the
     * toolkit has been provisioning `collections_seo` and the storefront has
     * read it since Batch 41 — nothing ever wrote a row. Optional here for the
     * reason the product service's is, and supplied in the composition root
     * for the reason B42-002 gives.
     */
    private readonly seo?: SeoPort,
    /**
     * Which languages this store publishes in (**B53-005**).
     *
     * Optional like the SEO port and for the same reason: a construction that
     * does not supply it behaves as a store with one language, which is what
     * every store was before Batch 52. It is NOT optional in the composition
     * root — a merchant who added French must be offered French here too.
     */
    private readonly storeLocales?: StoreLocalesPort,
  ) {}

  /**
   * This collection in one of the store's other languages (**B53-005**).
   *
   * The rules are core's — which locales are targets, what a blank means, when
   * a translation goes stale — because products, pages and blog posts need
   * exactly the same ones. What is the collection's own is which fields it
   * declares translatable and what its own text says.
   *
   * `get` first, so a collection in another store 404s before its satellite is
   * read: the table is keyed by owner id and an id is guessable.
   */
  async translationsFor(id: string, locale?: string | null): Promise<EntityTranslations> {
    const collection = await this.get(id);
    return readTranslations(this.translationSubject(collection), id, locale);
  }

  async saveTranslations(
    id: string,
    locale: string,
    values: Readonly<Record<string, string>>,
  ): Promise<EntityTranslations> {
    const collection = await this.get(id);
    return writeTranslations(this.translationSubject(collection), id, locale, values);
  }

  private translationSubject(collection: Collection): TranslationSubject {
    return {
      port: this.repository.translations,
      storeLocales: this.storeLocales,
      fields: COLLECTION_TRANSLATABLE_FIELDS,
      source: (field) => {
        const value = (collection as unknown as Record<string, unknown>)[field];
        return typeof value === 'string' ? value : '';
      },
      entity: 'collections',
    };
  }

  /**
   * The search listing a merchant typed for this collection.
   *
   * `get` first, so a collection in another store 404s before its SEO row is
   * touched: the satellite table is keyed by owner id, and an id is guessable.
   */
  async seoFor(id: string): Promise<SeoFields> {
    await this.get(id);
    return readSeo(this.seo, id);
  }

  /**
   * Saves the search listing.
   *
   * Separate from `updateDetails` for the same reason it is separate for
   * products and pages: a merchant editing the collection's title must not
   * silently rewrite a meta description somebody tuned for search.
   */
  async saveSeo(id: string, fields: SeoFields): Promise<SeoFields> {
    await this.get(id);
    return writeSeo(this.seo, id, fields, 'collections');
  }

  async list(query: ListQuery): Promise<Connection<Collection>> {
    return this.repository.list(query);
  }

  async get(id: string): Promise<Collection> {
    const collection = await this.repository.findById(id);
    if (!collection) throw new CollectionNotFoundError(id);
    return collection;
  }

  async create(input: {
    title: string;
    description?: string;
    handle?: string;
    type: Collection['type'];
  }): Promise<Collection> {
    const base = this.toolkit.slugify(input.handle ?? input.title);
    const taken = await this.repository.takenHandles(base);

    const collection: Collection = {
      id: this.toolkit.newId(),
      handle: this.toolkit.disambiguate(base, taken),
      title: input.title,
      description: input.description ?? '',
      type: input.type,
      match: 'all',
      // An automated collection needs a rule to be valid, so a new one starts
      // manual and becomes automated when its first condition is added.
      conditions: [],
      exclusions: [],
      productIds: [],
      sortOrder: 'manual',
      version: 1,
    };

    const seeded: Collection =
      input.type === 'automated'
        ? { ...collection, type: 'manual' }
        : collection;

    assertCollectionValid(seeded);
    const saved = await this.repository.insert(seeded);
    await this.toolkit.recordTimeline({ ownerId: saved.id, message: 'created this collection', changes: [] });
    return saved;
  }

  async updateDetails(input: {
    id: string;
    expectedVersion: number;
    title?: string;
    description?: string;
    sortOrder?: Collection['sortOrder'];
  }): Promise<Collection> {
    const existing = await this.get(input.id);
    const next: Collection = {
      ...existing,
      title: input.title ?? existing.title,
      description: input.description ?? existing.description,
      sortOrder: input.sortOrder ?? existing.sortOrder,
      version: existing.version + 1,
    };
    assertCollectionValid(next);
    const saved = await this.repository.update(next, input.expectedVersion);

    /**
     * A translation is only as current as its source (**B53-005**).
     *
     * The same rule the product write path applies, driven off what actually
     * moved rather than off what was posted — a PATCH that sends the same title
     * back has changed nothing, and a badge that appears anyway is a badge
     * merchants learn to ignore.
     */
    await markTranslationsOutdated(
      { port: this.repository.translations, fields: COLLECTION_TRANSLATABLE_FIELDS },
      saved.id,
      [
        ...(existing.title !== saved.title ? ['title'] : []),
        ...(existing.description !== saved.description ? ['description'] : []),
        ...(existing.handle !== saved.handle ? ['handle'] : []),
      ],
    );

    return saved;
  }

  /**
   * Replaces the rule set wholesale. Rules are edited as a group in the UI, and
   * a per-condition API would let a screen leave the collection in a state the
   * engine cannot evaluate between two calls.
   */
  async setRules(input: {
    id: string;
    expectedVersion: number;
    match: ConditionMatch;
    conditions: readonly Condition[];
    exclusions: readonly Condition[];
  }): Promise<Collection> {
    const existing = await this.get(input.id);

    if (existing.type === 'manual' && input.conditions.length > 0 && existing.productIds.length > 0) {
      throw new CollectionInvariantError(
        'conditions',
        'this collection has manual members — remove them before making it automated',
      );
    }

    const next: Collection = {
      ...existing,
      // Adding the first condition is what makes a collection automated; the
      // merchant does not choose a type separately from choosing rules.
      type: input.conditions.length > 0 ? 'automated' : 'manual',
      match: input.match,
      conditions: input.conditions,
      exclusions: input.conditions.length > 0 ? input.exclusions : [],
      version: existing.version + 1,
    };

    assertCollectionValid(next);
    const saved = await this.repository.update(next, input.expectedVersion);

    await this.toolkit.recordTimeline({
      ownerId: saved.id,
      message:
        input.conditions.length === 0
          ? 'removed all conditions — this collection is now manual'
          : `set ${input.conditions.length} condition(s) and ${input.exclusions.length} exclusion(s)`,
      changes: [],
    });
    return saved;
  }

  /**
   * A collection a merchant named, by handle or by title (**B44-001**).
   *
   * Both, because a spreadsheet cell says `Summer Sale` and a handle says
   * `summer-sale`, and asking a merchant which one their file uses is asking
   * them to know something about this platform's URL scheme before they can
   * import. The handle is tried first: it is unique, and a title is not.
   *
   * Null rather than created. An import that invents collections turns one
   * typo into store structure a merchant has to find and delete.
   */
  async byName(name: string): Promise<Collection | null> {
    const wanted = name.trim();
    if (wanted === '') return null;

    const slug = this.toolkit.slugify(wanted);
    const byHandle = await this.repository.findByHandle?.(slug);
    if (byHandle) return byHandle;

    const lowered = wanted.toLowerCase();
    const page = await this.repository.list({
      savedViewId: null,
      text: '',
      filters: [],
      sort: null,
      columns: [],
      cursor: null,
      before: null,
      // Bounded: this answers "does a collection with this name exist", and a
      // store with more collections than this has a naming problem an import
      // cannot solve by scanning further.
      limit: 250,
      selectedId: null,
      dialog: null,
    });

    return page.nodes.find((collection) => collection.title.toLowerCase() === lowered) ?? null;
  }

  /** Manual membership. Refused on an automated collection: two sources of truth. */
  async setProducts(input: {
    id: string;
    expectedVersion: number;
    productIds: readonly string[];
  }): Promise<Collection> {
    const existing = await this.get(input.id);
    if (existing.type === 'automated') {
      throw new CollectionInvariantError(
        'productIds',
        'this collection is automated — its members come from its conditions',
      );
    }

    const next: Collection = {
      ...existing,
      productIds: [...new Set(input.productIds)],
      version: existing.version + 1,
    };
    assertCollectionValid(next);
    return this.repository.update(next, input.expectedVersion);
  }

  async delete(id: string): Promise<void> {
    await this.get(id);
    await this.repository.softDelete(id);
  }

  get scope(): StoreId {
    return this.storeId;
  }
}
