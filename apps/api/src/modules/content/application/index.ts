/**
 * Content · application/index.ts
 * Use-cases: orchestration over the domain. Takes typed input, returns typed
 * DTOs, and knows nothing about HTTP, GraphQL or the queue — so every transport
 * calls the same code and they cannot diverge (§13.1).
 * Layer: application.
 */

import { type Connection, type ListQuery } from '@deservefirst/contracts';

import {
  EMPTY_SEO,
  SEO_DESCRIPTION_MAX,
  SEO_TITLE_MAX,
  redirectForHandleChange,
  sanitiseRichText,
  type SeoFields,
  type ToolkitPorts,
  type UrlRedirect,
} from '../../../core/entity-toolkit';
import {
  assertPolicyValid,
  blankPolicy,
  isPolicyKind,
  isPolicyPublished,
  POLICY_KINDS,
  POLICY_SHAPES,
  PolicyInvalidError,
  type Policy,
  type PolicyKind,
  assertDefinitionValid,
  assertEntryValid,
  assertPageHandleAvailable,
  assertPageValid,
  ContentInvariantError,
  entryDisplayName,
  type MetaobjectDefinition,
  type MetaobjectEntry,
  type MetaobjectFieldDefinition,
  type Page,
} from '../domain';

export interface PageRepository {
  findById(id: string): Promise<Page | null>;
  takenHandles(prefix: string): Promise<ReadonlySet<string>>;
  list(query: ListQuery): Promise<Connection<Page>>;
  insert(page: Page): Promise<Page>;
  update(page: Page, expectedVersion: number): Promise<Page>;
  softDelete(id: string): Promise<void>;
}

export interface DefinitionRepository {
  findById(id: string): Promise<MetaobjectDefinition | null>;
  findByType(type: string): Promise<MetaobjectDefinition | null>;
  list(query: ListQuery): Promise<Connection<MetaobjectDefinition>>;
  insert(definition: MetaobjectDefinition): Promise<MetaobjectDefinition>;
  update(definition: MetaobjectDefinition, expectedVersion: number): Promise<MetaobjectDefinition>;
  softDelete(id: string): Promise<void>;
}

export interface EntryRepository {
  findById(id: string): Promise<MetaobjectEntry | null>;
  takenHandlesFor(definitionId: string, prefix: string): Promise<ReadonlySet<string>>;
  listFor(definitionId: string, query: ListQuery): Promise<Connection<MetaobjectEntry>>;
  countFor(definitionId: string): Promise<number>;
  insert(entry: MetaobjectEntry): Promise<MetaobjectEntry>;
  update(entry: MetaobjectEntry, expectedVersion: number): Promise<MetaobjectEntry>;
  softDelete(id: string): Promise<void>;
}

/**
 * Refuses a search listing the product should not store.
 *
 * The limits are core's, and they are advisory to a search engine rather than
 * structural — so a title over 60 characters is a WARNING on the preview, not a
 * refusal. What is refused is what would break the record: a canonical URL that
 * is not a URL, and text long enough to be a paste accident rather than a
 * description.
 */
export function assertSeoValid(fields: SeoFields): void {
  const tooLong = (value: string | null, limit: number) => (value ?? '').length > limit;

  // Ten times the advisory limit: comfortably past "they went long on purpose"
  // and into "something pasted a document in here".
  if (tooLong(fields.title, SEO_TITLE_MAX * 10)) {
    throw Object.assign(new Error('That page title is too long to store.'), {
      status: 422,
      code: 'validation_failed',
      pointer: 'title',
    });
  }
  if (tooLong(fields.description, SEO_DESCRIPTION_MAX * 10)) {
    throw Object.assign(new Error('That meta description is too long to store.'), {
      status: 422,
      code: 'validation_failed',
      pointer: 'description',
    });
  }
  if (fields.canonicalUrl) {
    try {
      const url = new URL(fields.canonicalUrl);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('scheme');
    } catch {
      throw Object.assign(new Error('A canonical URL must be a full http or https address.'), {
        status: 422,
        code: 'validation_failed',
        pointer: 'canonicalUrl',
      });
    }
  }
}

export class ContentNotFoundError extends Error {
  readonly status = 404;
  constructor(what: string, id: string) {
    super(`No ${what} with id "${id}" in this store.`);
    this.name = 'ContentNotFoundError';
  }
}

/** Where a page's search listing is stored, and where its redirects go. */
export interface SeoPort {
  get(ownerId: string): Promise<SeoFields>;
  put(ownerId: string, fields: SeoFields): Promise<void>;
}

export interface RedirectPort {
  record(redirect: UrlRedirect): Promise<void>;
}

export class PageService {
  constructor(
    private readonly repository: PageRepository,
    private readonly toolkit: ToolkitPorts,
    /**
     * Optional so the tests that only care about page records can build one
     * without them — and so this stayed a drop-in change rather than a rewrite
     * of every construction site.
     */
    private readonly seo?: SeoPort,
    private readonly redirects?: RedirectPort,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** The search listing for a page. Empty rather than missing when never set. */
  async seoFor(id: string): Promise<SeoFields> {
    await this.get(id);
    return this.seo ? this.seo.get(id) : EMPTY_SEO;
  }

  /**
   * Saves the search listing.
   *
   * Separate from `update` for the reason publishing is separate from saving:
   * these are the fields a merchant tunes for search, and a body edit should
   * not quietly rewrite them because the form happened to post everything.
   */
  async saveSeo(id: string, fields: SeoFields): Promise<SeoFields> {
    await this.get(id);
    assertSeoValid(fields);
    if (this.seo) await this.seo.put(id, fields);
    return fields;
  }

  async list(query: ListQuery): Promise<Connection<Page>> {
    return this.repository.list(query);
  }

  async get(id: string): Promise<Page> {
    const page = await this.repository.findById(id);
    if (!page) throw new ContentNotFoundError('page', id);
    return page;
  }

  async create(input: { title: string; body?: string; handle?: string }): Promise<Page> {
    const base = this.toolkit.slugify(input.handle ?? input.title);
    assertPageHandleAvailable(base);

    const page: Page = {
      id: this.toolkit.newId(),
      handle: this.toolkit.disambiguate(base, await this.repository.takenHandles(base)),
      title: input.title,
      /**
       * Sanitised on the way in, because the theme renders this unescaped.
       *
       * `{{ page.content }}` is emitted raw — matching the reference — so a
       * `<script>` stored here runs in every shopper's browser. Cleaning on
       * write means every reader (theme, API, export) is safe without having to
       * remember; cleaning on read would make the one that forgot the hole.
       */
      body: sanitiseRichText(input.body ?? '').html,
      // New pages start as drafts. Publishing on create would put a half-written
      // page live the moment someone names it.
      status: 'draft',
      templateSuffix: null,
      publishedAt: null,
      version: 1,
    };

    assertPageValid(page);
    const saved = await this.repository.insert(page);
    await this.toolkit.recordTimeline({
      ownerId: saved.id,
      message: `page "${saved.title}" created`,
      changes: [],
    });
    return saved;
  }

  /**
   * A copy of a page, as a draft.
   *
   * This is how a merchant works on next season's version of a landing page
   * without touching the one customers are reading — the alternative is editing
   * the live page and hoping to finish before anyone notices, which is exactly
   * what draft/published exists to prevent.
   *
   * Always a draft, whatever the original was. A copy that arrived published
   * would put a second, near-identical page on the storefront the moment it was
   * made — and two pages with the same content compete with each other in
   * search, which is the opposite of what the merchant wanted.
   */
  async duplicate(id: string): Promise<Page> {
    const original = await this.get(id);

    const copy = await this.create({
      title: `${original.title} copy`,
      body: original.body,
    });

    /**
     * The search listing comes too, including the canonical URL.
     *
     * Copying it looks wrong for about a second, and is right: a canonical
     * pointing at the original is precisely what a duplicate should tell a
     * search engine. What it must NOT inherit is a canonical the merchant set
     * to something else — and it does not, because that is the original's own
     * value and it means the same thing on the copy.
     */
    if (this.seo) {
      const seo = await this.seo.get(original.id);
      // By value, not by identity: most pages have no row at all, and writing an
      // empty one for every copy would fill the table with rows that say nothing.
      const configured =
        seo.title !== null ||
        seo.description !== null ||
        seo.canonicalUrl !== null ||
        seo.ogImageUrl !== null ||
        seo.noIndex ||
        seo.noFollow;
      if (configured) await this.seo.put(copy.id, seo);
    }

    await this.toolkit.recordTimeline({
      ownerId: copy.id,
      message: `page "${copy.title}" duplicated from "${original.title}"`,
      changes: [],
    });
    return copy;
  }

  async update(
    id: string,
    expectedVersion: number,
    patch: { title?: string; body?: string; handle?: string; templateSuffix?: string | null },
  ): Promise<Page & { removedFromBody?: readonly string[] }> {
    const current = await this.get(id);

    /**
     * Cleaned once, and what it took out is carried back to the caller.
     *
     * A merchant who pastes an embed and gets a page without it will assume the
     * save failed. Saying "we removed an iframe" is the difference between a
     * platform that edited their work and one that hid the edit.
     */
    const cleaned = sanitiseRichText(patch.body ?? '');

    let handle = current.handle;
    if (patch.handle !== undefined && patch.handle !== current.handle) {
      const base = this.toolkit.slugify(patch.handle);
      assertPageHandleAvailable(base);
      handle = this.toolkit.disambiguate(base, await this.repository.takenHandles(base));
    }

    const next: Page = {
      ...current,
      handle,
      title: patch.title ?? current.title,
      // Same rule as create — see there for why it is on the way in.
      body: patch.body === undefined ? current.body : cleaned.html,
      templateSuffix:
        patch.templateSuffix === undefined ? current.templateSuffix : patch.templateSuffix,
      version: current.version + 1,
    };

    assertPageValid(next);
    const saved = await this.repository.update(next, expectedVersion);

    /**
     * A handle change leaves a redirect behind.
     *
     * Every link to the old address — a share, a menu entry, a search result —
     * points at nothing the moment the handle moves, and the merchant who
     * renamed it has no way to know. The storefront has read `url_redirects`
     * since it was built; this is the write that was missing.
     */
    if (this.redirects) {
      const redirect = redirectForHandleChange(
        '' as never,
        'pages',
        current.handle,
        saved.handle,
        this.now(),
      );
      if (redirect) await this.redirects.record(redirect);
    }

    const removedFromBody = patch.body === undefined ? [] : cleaned.removed;

    const changes = [
      changeOf('title', current.title, saved.title),
      changeOf('handle', current.handle, saved.handle),
    ].filter((change): change is { field: string; from: unknown; to: unknown } => change !== null);

    if (changes.length > 0) {
      await this.toolkit.recordTimeline({
        ownerId: saved.id,
        message: `page "${saved.title}" edited`,
        changes,
      });
    }
    return { ...saved, removedFromBody };
  }

  /**
   * Publishing stamps the date the FIRST time only.
   *
   * A page can be republished after edits, and the original date is kept —
   * "posted on" refers to when the page appeared, and moving it every time
   * someone fixes a typo is a lie about the page.
   */
  async setStatus(id: string, expectedVersion: number, status: Page['status']): Promise<Page> {
    const current = await this.get(id);
    if (current.status === status) return current;

    const next: Page = {
      ...current,
      status,
      publishedAt:
        status === 'published' ? (current.publishedAt ?? this.toolkit.now()) : current.publishedAt,
      version: current.version + 1,
    };

    assertPageValid(next);
    const saved = await this.repository.update(next, expectedVersion);

    await this.toolkit.recordTimeline({
      ownerId: saved.id,
      message: `page "${saved.title}" ${status === 'published' ? 'published' : 'unpublished'}`,
      changes: [{ field: 'status', from: current.status, to: status }],
    });
    await this.toolkit.emit(`content.page.${status === 'published' ? 'published' : 'unpublished'}`, {
      pageId: saved.id,
      handle: saved.handle,
    });
    return saved;
  }

  async delete(id: string): Promise<void> {
    await this.get(id);
    await this.repository.softDelete(id);
  }
}

/**
 * The store's legal pages.
 *
 * Every kind is always answered, written or not — the set is closed and a theme
 * asks for each by name, so "you have not written a refund policy" is a real
 * answer and an absent row is not. Saving one is an upsert for the same reason:
 * there is exactly one refund policy per store, and asking a merchant to
 * "create" it before editing it would be ceremony over a row that must exist.
 */
export class PolicyService {
  constructor(
    private readonly repository: {
      all(): Promise<readonly Policy[]>;
      findByKind(kind: PolicyKind): Promise<Policy | null>;
      insert(policy: Policy): Promise<Policy>;
      update(policy: Policy, expectedVersion: number): Promise<Policy>;
    },
    private readonly toolkit: ToolkitPorts,
  ) {}

  /** All six kinds, each with whatever the merchant has written. */
  async list(): Promise<readonly (Policy & { published: boolean; purpose: string })[]> {
    const written = new Map((await this.repository.all()).map((policy) => [policy.policyType, policy]));

    return POLICY_KINDS.map((kind) => {
      const existing = written.get(kind);
      const policy: Policy = existing ?? { ...blankPolicy(kind), id: '', version: 0 };
      return {
        ...policy,
        published: isPolicyPublished(policy),
        purpose: POLICY_SHAPES[kind].purpose,
      };
    });
  }

  async save(kind: PolicyKind, input: { title?: string; body?: string }): Promise<Policy> {
    if (!isPolicyKind(kind)) {
      throw new PolicyInvalidError(`"${kind}" is not a policy this platform knows.`);
    }

    const existing = await this.repository.findByKind(kind);
    const base = existing ?? { ...blankPolicy(kind), id: this.toolkit.newId(), version: 0 };

    const next: Policy = {
      ...base,
      title: input.title === undefined ? base.title : input.title.trim(),
      // A policy is rendered by the theme the same way a page is.
      body: input.body === undefined ? base.body : sanitiseRichText(input.body).html,
    };

    assertPolicyValid(next);

    const saved = existing
      ? await this.repository.update({ ...next, version: existing.version + 1 }, existing.version)
      : await this.repository.insert({ ...next, version: 1 });

    /**
     * The timeline records the transition a merchant will ask about later:
     * "when did our refund policy go live on the site".
     */
    const was = isPolicyPublished(base);
    const now = isPolicyPublished(saved);
    await this.toolkit.recordTimeline({
      ownerId: saved.id,
      message:
        was === now
          ? `${POLICY_SHAPES[kind].label} edited`
          : now
            ? `${POLICY_SHAPES[kind].label} published to the storefront`
            : `${POLICY_SHAPES[kind].label} emptied — the storefront stops linking to it`,
      changes: [],
    });

    return saved;
  }
}

export class MetaobjectService {
  constructor(
    private readonly definitions: DefinitionRepository,
    private readonly entries: EntryRepository,
    private readonly toolkit: ToolkitPorts,
  ) {}

  // --- definitions -----------------------------------------------------------

  async listDefinitions(query: ListQuery): Promise<Connection<MetaobjectDefinition>> {
    return this.definitions.list(query);
  }

  async getDefinition(id: string): Promise<MetaobjectDefinition> {
    const definition = await this.definitions.findById(id);
    if (!definition) throw new ContentNotFoundError('metaobject definition', id);
    return definition;
  }

  async createDefinition(input: {
    type: string;
    name: string;
    description?: string | null;
    fields: readonly MetaobjectFieldDefinition[];
    displayNameKey?: string | null;
  }): Promise<MetaobjectDefinition> {
    if (await this.definitions.findByType(input.type)) {
      throw new ContentInvariantError('type', `"${input.type}" is already defined in this store`);
    }

    const definition: MetaobjectDefinition = {
      id: this.toolkit.newId(),
      type: input.type,
      name: input.name,
      description: input.description ?? null,
      fields: input.fields,
      displayNameKey: input.displayNameKey ?? input.fields[0]?.key ?? null,
      version: 1,
    };

    assertDefinitionValid(definition);
    return this.definitions.insert(definition);
  }

  /**
   * Changing a definition must not invalidate what is already stored, so
   * removing a field, changing its type, or adding a required one is refused
   * while entries exist.
   *
   * The alternative — accept it and let existing entries fail validation the
   * next time anyone opens them — turns one careless edit into a pile of records
   * nobody can save, discovered one at a time by whoever opens them.
   */
  async updateDefinition(
    id: string,
    expectedVersion: number,
    patch: {
      name?: string;
      description?: string | null;
      fields?: readonly MetaobjectFieldDefinition[];
      displayNameKey?: string | null;
    },
  ): Promise<MetaobjectDefinition> {
    const current = await this.getDefinition(id);

    if (patch.fields) {
      const entryCount = await this.entries.countFor(id);
      if (entryCount > 0) assertFieldsCompatible(current.fields, patch.fields, entryCount);
    }

    const next: MetaobjectDefinition = {
      ...current,
      name: patch.name ?? current.name,
      description: patch.description === undefined ? current.description : patch.description,
      fields: patch.fields ?? current.fields,
      displayNameKey:
        patch.displayNameKey === undefined ? current.displayNameKey : patch.displayNameKey,
      version: current.version + 1,
    };

    assertDefinitionValid(next);
    return this.definitions.update(next, expectedVersion);
  }

  // --- entries ---------------------------------------------------------------

  async listEntries(
    definitionId: string,
    query: ListQuery,
  ): Promise<{ definition: MetaobjectDefinition; entries: Connection<MetaobjectEntry> }> {
    const definition = await this.getDefinition(definitionId);
    return { definition, entries: await this.entries.listFor(definitionId, query) };
  }

  async getEntry(id: string): Promise<{ definition: MetaobjectDefinition; entry: MetaobjectEntry }> {
    const entry = await this.entries.findById(id);
    if (!entry) throw new ContentNotFoundError('metaobject entry', id);
    return { definition: await this.getDefinition(entry.definitionId), entry };
  }

  async createEntry(input: {
    definitionId: string;
    handle?: string;
    values: Record<string, unknown>;
  }): Promise<MetaobjectEntry> {
    const definition = await this.getDefinition(input.definitionId);

    const draft: MetaobjectEntry = {
      id: this.toolkit.newId(),
      definitionId: definition.id,
      handle: 'pending',
      values: input.values,
      status: 'draft',
      version: 1,
    };

    // Validated before a handle is derived: naming a record we are about to
    // reject would consume a handle from the store's namespace for nothing.
    assertEntryValid(definition, draft);

    const base = this.toolkit.slugify(input.handle ?? entryDisplayName(definition, draft));
    const entry: MetaobjectEntry = {
      ...draft,
      handle: this.toolkit.disambiguate(base, await this.entries.takenHandlesFor(definition.id, base)),
    };

    return this.entries.insert(entry);
  }

  async updateEntry(
    id: string,
    expectedVersion: number,
    patch: { values?: Record<string, unknown>; status?: MetaobjectEntry['status'] },
  ): Promise<MetaobjectEntry> {
    const { definition, entry } = await this.getEntry(id);

    const next: MetaobjectEntry = {
      ...entry,
      // Values are replaced wholesale rather than merged: a merged patch cannot
      // express clearing a field, and a form that cannot clear a field is a form
      // people work around.
      values: patch.values ?? entry.values,
      status: patch.status ?? entry.status,
      version: entry.version + 1,
    };

    assertEntryValid(definition, next);
    return this.entries.update(next, expectedVersion);
  }

  async deleteEntry(id: string): Promise<void> {
    await this.getEntry(id);
    await this.entries.softDelete(id);
  }
}

/** Refuses definition edits that would invalidate entries already stored. */
function assertFieldsCompatible(
  before: readonly MetaobjectFieldDefinition[],
  after: readonly MetaobjectFieldDefinition[],
  entryCount: number,
): void {
  const now = new Map(after.map((field) => [field.key, field]));
  const records = `${entryCount} ${entryCount === 1 ? 'entry' : 'entries'}`;

  for (const field of before) {
    const replacement = now.get(field.key);

    if (!replacement) {
      throw new ContentInvariantError(
        'fields',
        `"${field.name}" cannot be removed while ${records} still use this type`,
      );
    }
    if (replacement.type !== field.type) {
      throw new ContentInvariantError(
        'fields',
        `"${field.name}" cannot change type while ${records} still use this type`,
      );
    }
  }

  for (const field of after) {
    const existed = before.some((entry) => entry.key === field.key);
    if (!existed && field.required) {
      throw new ContentInvariantError(
        'fields',
        `"${field.name}" cannot be added as required while ${records} already exist — ` +
          `add it optional, fill it in, then require it`,
      );
    }
  }
}

function changeOf(field: string, from: unknown, to: unknown) {
  return from === to ? null : { field, from, to };
}
export * from './menu-blog-service';
