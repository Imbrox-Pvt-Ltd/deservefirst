/**
 * Content · application/index.ts
 * Use-cases: orchestration over the domain. Takes typed input, returns typed
 * DTOs, and knows nothing about HTTP, GraphQL or the queue — so every transport
 * calls the same code and they cannot diverge (§13.1).
 * Layer: application.
 */

import {
  fieldsMove,
  withFieldValues,
  type EntryLabel,
  type FieldReader,
  type FieldSnapshot,
  type FieldValues,
  type PreparedFields,
  type RecordFields,
  type WithFields,
} from './custom-field-values';
import { heldByOthers } from './custom-field-service';
import { addedReferences, referenceProblem, type ReferenceLookups } from './field-references';
import {
  CONTENT_TYPE_LIMITS,
  entryTranslationKey,
  holdsEntries,
  referencesIn,
  NEW_CONTENT_TYPE,
  publicName,
  publishesPages,
  sanitiseRichText,
  withParagraphs,
  type Connection,
  type ContentToShow,
  type ContentTypeSettings,
  type ListQuery,
} from '@deservefirst/contracts';

import { pageResource, policyResource } from '../contracts';

import {
  assertMayChangeLive,
  assertSeoValid,
  BY_PLATFORM,
  EMPTY_SEO,
  markTranslationsOutdated,
  mayPublish,
  readSeo,
  readTranslations,
  writeSeo,
  writeTranslations,
  redirectForHandleChange,
  type EntityTranslations,
  type PublishRight,
  type Reach,
  type TranslationRevisions,
  type SeoFields,
  type SeoPort,
  type StoreLocalesPort,
  type WantedHandle,
  writeNamed,
  type ToolkitPorts,
  type TranslationPort,
  type TranslationSubject,
  type UrlRedirect,
  StaleWriteError,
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
  assertSettingsValid,
  canNameEntry,
  hiddenValues,
  isEntryLive,
  movesVisibility,
  settingsWithout,
  shownValues,
  withEntryText,
  withEntryVisibility,
  type EntryVisibility,
  checkedEntryValues,
  completeEntryValues,
  entryTarget,
  valueRefusal,
  assertHasContentToShow,
  assertPageHandleAvailable,
  isReservedPageHandle,
  assertPageValid,
  ContentInvariantError,
  entryDisplayName,
  type MetaobjectDefinition,
  type MetaobjectEntry,
  fieldTypeChanges,
  type FieldTypeChange,
  type MetaobjectFieldDefinition,
  type Page,
} from '../domain';

import type { ListRefinement } from '../../../core/list-engine';
import { CONTENT_EVENTS } from '../events';
import { publishNotAllowed } from './blog-post-service';
import {
  entryIdentity, NO_EXTRAS, NO_INDEX, typeIdentity,
  type EntryExtras, type EntryRevision, type FieldErasure, type FieldIndex, type PageAddresses,
} from './content-type-ports';
import { assertMayChangeEntry, type EntryActor, type entryReach } from './entry-live';
import { assertMayReshape, changesWhatReadersSee } from './type-live';
import { movedKeys, restoredValues, sameValue, valuesMoved, versionValues } from './entry-versions';
import { cleanTranslatedBody, cleanTranslatedHandle } from './body';
import { mergeListing } from './menu-blog-service';
import { eachOf, type BulkResult } from './bulk';
import { rememberHandle, type EarlierHandlesPort } from './earlier-handles';
import { typeTexts } from './entry-page-service';

export { type BulkResult } from './bulk';

const shown = (page: Page): ContentToShow => ({
  body: page.body,
  hasImage: false,
  hasTemplate: page.templateSuffix !== null,
  visibility: page.status === 'published' ? 'visible' : page.scheduledAt ? 'scheduled' : 'hidden',
});

export const PAGE_BULK_ACTIONS = ['publish', 'unpublish', 'delete'] as const;
export type PageBulkAction = (typeof PAGE_BULK_ACTIONS)[number];

export interface PageRepository {
  findById(id: string): Promise<Page | null>;
  takenHandles(prefix: string): Promise<ReadonlySet<string>>;
  list(query: ListQuery): Promise<Connection<Page>>;
  insert(page: Page): Promise<Page>;
  update(page: Page, expectedVersion: number): Promise<Page>;
  softDelete(id: string): Promise<void>;
  /** Drafts whose scheduled moment has arrived, for the store in context. */
  dueForPublish(at: Date): Promise<readonly Page[]>;
}

export interface DefinitionRepository {
  findById(id: string): Promise<MetaobjectDefinition | null>;
  findByType(type: string): Promise<MetaobjectDefinition | null>;
  findByAddress(address: string): Promise<MetaobjectDefinition | null>;
  count(): Promise<number>;
  list(query: ListQuery): Promise<Connection<MetaobjectDefinition>>;
  insert(definition: MetaobjectDefinition): Promise<MetaobjectDefinition>;
  update(definition: MetaobjectDefinition, expectedVersion: number): Promise<MetaobjectDefinition>;
  softDelete(id: string): Promise<void>;
}

export interface EntryRepository {
  findById(id: string): Promise<MetaobjectEntry | null>;
  withIds(ids: readonly string[]): Promise<readonly MetaobjectEntry[]>;
  withHandles(definitionId: string, handles: readonly string[]): Promise<readonly MetaobjectEntry[]>;
  newestOf(definitionId: string, limit: number, handle?: string): Promise<readonly MetaobjectEntry[]>;
  takenHandlesFor(definitionId: string, prefix: string): Promise<ReadonlySet<string>>;
  listFor(definitionId: string, query: ListQuery, narrowed?: Omit<ListRefinement, 'query'>): Promise<Connection<MetaobjectEntry>>;
  countFor(definitionId: string): Promise<number>;
  softDeleteAllOf(definitionId: string): Promise<void>;
  /** How far the entries of a type reach: `live` if any is, else `scheduled` if any will be. */
  reachOf(definitionId: string, now: Date): Promise<ReturnType<typeof entryReach>>;
  /** How many entries of a type hold something under this key. */
  countHolding(definitionId: string, key: string): Promise<number>;
  /** The same, of the entries readers have or will have. */
  countPublishedHolding(definitionId: string, key: string): Promise<number>;
  /** Takes the key out of every entry of the type, and out of their saved versions. */
  eraseValues(definitionId: string, key: string): Promise<void>;
  /** Marks entries whose date has come, and answers with the ones it marked. */
  claimNewlyVisible(now: Date): Promise<readonly MetaobjectEntry[]>;
  /** `checkedAgainst` is the fields the values were checked by. Refused as stale when a kind has changed since. */
  insert(entry: MetaobjectEntry, checkedAgainst: readonly MetaobjectFieldDefinition[]): Promise<MetaobjectEntry>;
  /** `was` is the handle it had. One that this changes is recorded with it. */
  update(
    entry: MetaobjectEntry,
    expectedVersion: number,
    checkedAgainst: readonly MetaobjectFieldDefinition[],
    was?: string | null,
  ): Promise<MetaobjectEntry>;
  /**
   * Saves the type with its new kinds of field, and every entry's values as
   * those keep them. Answers with what does not fit, and then nothing is saved.
   */
  changeFieldTypes(
    next: MetaobjectDefinition,
    expectedVersion: number,
    changes: readonly FieldTypeChange[],
  ): Promise<{ readonly key: string; readonly count: number } | null>;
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
export class ContentNotFoundError extends Error {
  readonly status = 404;
  constructor(what: string, id: string) {
    super(`No ${what} with id "${id}" in this store.`);
    this.name = 'ContentNotFoundError';
  }
}

/** Where a page's search listing is stored, and where its redirects go. */
export interface RedirectPort {
  record(redirect: UrlRedirect): Promise<void>;
}

/** One saved version of a page's content. */
export interface PageRevision {
  readonly id: string;
  readonly pageId: string;
  readonly pageVersion: number;
  readonly title: string;
  readonly body: string;
  readonly customFields: FieldSnapshot | null;
  readonly authorName: string | null;
  readonly reason: 'saved' | 'restored';
  readonly restoredFromVersion: number | null;
  readonly createdAt: string;
}

/**
 * Where saved versions live.
 *
 * Its own store rather than a field on the page: a page edited weekly for two
 * years is two years of bodies, and none of them belong in memory every time
 * somebody opens the editor.
 */
/**
 * Turns the id the session carries into a name a merchant recognises.
 *
 * The request context knows WHO edited, as a user id; a version list showing
 * `d7843de9-…` answers nobody's question. Content cannot read the auth module's
 * tables, so the lookup is injected — and returns null rather than the id when
 * the person cannot be named.
 */
export type AuthorNamePort = (userId: string) => Promise<string | null>;

export interface PageRevisionPort {
  append(revision: Omit<PageRevision, 'id' | 'createdAt'>): Promise<void>;
  list(pageId: string, limit?: number): Promise<readonly PageRevision[]>;
  find(pageId: string, revisionId: string): Promise<PageRevision | null>;
}

/** Nothing to restore to. Raised rather than returning a page unchanged. */
export class PageRevisionNotFoundError extends Error {
  readonly status = 404;
  readonly code = 'not_found';
  constructor(revisionId: string, what: 'page' | 'post' | 'entry' | 'policy' = 'page') {
    super(`No saved version "${revisionId}" for this ${what}.`);
    this.name = 'PageRevisionNotFoundError';
  }
}

/**
 * Whether a save changed what a merchant would want back.
 *
 * A version per PATCH would fill the list with rows that differ in nothing —
 * pressing Save twice, or a handle-only rename — and a history nobody can read
 * is a history nobody uses.
 */
function contentChanged(before: { title: string; body: string }, after: { title: string; body: string }): boolean {
  return before.title !== after.title || before.body !== after.body;
}

/**
 * The fields a Page may be translated in (**B53-005**).
 *
 * From the resource that already declares them, for the reason the product's
 * list is derived: `pages_translations` is provisioned from the manifest, and
 * two lists that must agree are two lists that will not.
 *
 * **`handle` is offered again from Batch 61** (**B59-004**). It was withheld
 * from Batch 57 to Batch 60, because the entity declared it translatable and
 * the panel offered it from Batch 52 — which meant a merchant could type an
 * address the storefront never served. It comes back only now that a
 * translated page address has all four parts §37.6 asks for: the router
 * resolves the translated handle and the source one, a rename records a 301,
 * the canonical and alternates pick one address per language, and
 * `sitemap_page_1.xml` lists each language's own. Blog posts, blogs and
 * policies still withhold it, for the reason this entity used to.
 */
export const PAGE_TRANSLATABLE_FIELDS: readonly string[] = pageResource.fields
  .filter((field) => field.translatable)
  .map((field) => field.name);

/** Whether readers have it, or will without anybody deciding again. */
const reach = (page: Page): Reach =>
  page.status === 'published' ? 'live' : page.scheduledAt ? 'scheduled' : 'draft';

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
    /**
     * Optional for the same reason `seo` is: a test that cares about page
     * records should not have to stand up a version store. Absent means the
     * page still saves and the screen says versions are unavailable — it never
     * means a save is silently unversioned behind a UI that claims otherwise.
     */
    private readonly revisions?: PageRevisionPort,
    private readonly authorName?: AuthorNamePort,
    /** This page's other languages, and which ones the store publishes in (**B53-005**). */
    private readonly translations?: TranslationPort,
    private readonly storeLocales?: StoreLocalesPort,
    /**
     * Where a moved TRANSLATED address is recorded (**B59-004**).
     *
     * Separate from `redirects` above, which records a source-handle rename
     * through this module's own `UrlRedirect` shape. This one is the writer
     * products and collections share — `recordSystemRedirect` in the
     * composition root — so a rule the platform writes on a merchant's behalf
     * lands marked `bySystem` and the redirects screen can say **Automatic**
     * (**B58-007**), and so the swallowed-refusal path exists once rather than
     * three times (**B60-003**).
     */
    private readonly recordRedirect?: (from: string, to: string) => Promise<void>,
    /** The store's own fields on its pages. */
    private readonly fields?: RecordFields,
    /** Content types answer under `/pages` too, and two things cannot share an address. */
    private readonly types?: PageAddresses,
    private readonly earlier?: EarlierHandlesPort,
    private readonly index: FieldIndex = NO_INDEX,
  ) {}

  private async wantedHandle(wanted: string): Promise<WantedHandle> {
    const base = this.toolkit.slugify(wanted) || 'page';
    assertPageHandleAvailable(base);
    const [pages, types] = await Promise.all([this.repository.takenHandles(base), this.types?.typesStarting(base)]);
    return { base, taken: new Set([...pages, ...(types ?? [])]) };
  }

  /** What a page holds in the store's own fields, by `namespace.key`. */
  async fieldsOf(id: string): Promise<FieldValues> {
    return this.fields ? this.fields.read(id) : {};
  }

  /**
   * This page in one of the store's other languages (**B53-005**).
   *
   * `pages_translations` has been provisioned since `Page` declared
   * `translatableFields` and had never been written to — the same absence
   * products had until Batch 52, and pages are the entity a merchant is most
   * likely to want in two languages, because an About page IS the copy.
   *
   * `get` first, so a page in another store 404s before its satellite is read.
   */
  async translationsFor(id: string, locale?: string | null): Promise<EntityTranslations> {
    const page = await this.get(id);
    return readTranslations(this.translationSubject(page), id, locale);
  }

  /**
   * Saves this page's text in one language (**B53-005**, **B59-004**).
   *
   * A translated handle is an ADDRESS, so moving it leaves a redirect — the
   * rule a source rename has followed since Batch 44, a translated product
   * handle since Batch 58 and a collection since Batch 60. Read BEFORE the
   * write, because afterwards there is nothing left to compare against.
   *
   * Only when a handle that already existed MOVES. A first translation creates
   * an address rather than moving one, and clearing one records nothing
   * either: the source handle keeps resolving under the prefix by the router's
   * own rule, so a redirect would point away from an address that still works.
   */
  async saveTranslations(
    id: string,
    locale: string,
    values: Readonly<Record<string, string>>,
    right: PublishRight,
    revisions?: TranslationRevisions,
  ): Promise<EntityTranslations> {
    const page = await this.get(id);
    const address = (cleanTranslatedHandle(values).handle ?? values.handle ?? '').trim();
    const holder = address === '' ? null : ((await this.types?.typeAt(address)) ?? null);
    if (holder !== null) {
      throw new ContentInvariantError('handle', 'is the address of a content type', 'content.error.pageAddressTaken', { address, name: holder });
    }
    assertMayChangeLive(right, reach(page));

    const before = this.translations ? await this.translations.forOwner(id, locale) : {};

    const saved = await writeTranslations(this.translationSubject(page), id, locale, {
      ...values,
      ...cleanTranslatedBody(values),
      ...cleanTranslatedHandle(values),
    }, revisions);
    await this.announceEdit(page);

    const was = before.handle?.value?.trim() ?? '';
    const now = saved.entries.find((entry) => entry.field === 'handle')?.value.trim() ?? '';
    // A redirect is public, whoever's draft it is for.
    if (this.recordRedirect && mayPublish(right) && was !== '' && now !== '' && was !== now) {
      const prefix = locale.trim().toLowerCase();
      await this.recordRedirect(`/${prefix}/pages/${was}`, `/${prefix}/pages/${now}`);
    }

    return saved;
  }

  private translationSubject(page: Page): TranslationSubject {
    return {
      port: this.translations,
      storeLocales: this.storeLocales,
      fields: PAGE_TRANSLATABLE_FIELDS,
      source: (field) => {
        const value = (page as unknown as Record<string, unknown>)[field];
        return typeof value === 'string' ? value : '';
      },
      entity: 'pages',
    };
  }

  /** The search listing for a page. Empty rather than missing when never set. */
  async seoFor(id: string): Promise<SeoFields> {
    await this.get(id);
    return readSeo(this.seo, id);
  }

  /**
   * Saves the search listing.
   *
   * Separate from `update` for the reason publishing is separate from saving:
   * these are the fields a merchant tunes for search, and a body edit should
   * not quietly rewrite them because the form happened to post everything.
   *
   * **This was the forgiving version until Batch 43** — `if (this.seo) await …`
   * then `return fields`, which is exactly the silent success B42-002 named in
   * the product service. It was found here while writing the third and fourth
   * writers, and the fix was applied to one service rather than to the rule.
   * The rule is in core now, so this cannot drift back.
   */
  async saveSeo(id: string, fields: SeoFields, right: PublishRight): Promise<SeoFields> {
    assertMayChangeLive(right, reach(await this.get(id)));
    return writeSeo(this.seo, id, fields, 'pages');
  }

  async list(query: ListQuery): Promise<Connection<Page>> {
    return this.repository.list(query);
  }

  async get(id: string): Promise<Page> {
    const page = await this.repository.findById(id);
    if (!page) throw new ContentNotFoundError('page', id);
    return page;
  }

  async create(
    input: {
      title: string;
      body?: string;
      handle?: string;
      templateSuffix?: string | null;
      fields?: FieldValues;
    },
    author: string | null = null,
    reader: FieldReader = {},
    /** A page whose field values this one starts with, as they are. */
    copyFieldsFrom: string | null = null,
  ): Promise<Page> {
    const wanted = await this.wantedHandle(input.handle ?? input.title);
    const page: Page = {
      id: this.toolkit.newId(),
      handle: this.toolkit.disambiguate(wanted.base, wanted.taken),
      title: input.title,
      /**
       * Sanitised on the way in, because the theme renders this unescaped.
       *
       * `{{ page.content }}` is emitted raw — matching the reference — so a
       * `<script>` stored here runs in every shopper's browser. Cleaning on
       * write means every reader (theme, API, export) is safe without having to
       * remember; cleaning on read would make the one that forgot the hole.
       */
      body: sanitiseRichText(input.body ?? '', 'staffContent').html,
      // New pages start as drafts. Publishing on create would put a half-written
      // page live the moment someone names it.
      status: 'draft',
      templateSuffix: input.templateSuffix ?? null,
      publishedAt: null,
      scheduledAt: null,
      version: 1,
    };

    assertPageValid(page);
    const fields = await this.fields?.prepare(null, input.fields, reader);
    const saved = await writeNamed(wanted, (handle) =>
      this.index.saving({ kind: 'page' }, page.id, async () => {
        const inserted = await this.repository.insert({ ...page, handle });
        if (fields) await this.fields!.write(page.id, fields);
        if (copyFieldsFrom) await this.fields?.copy(copyFieldsFrom, page.id);
        return inserted;
      }),
    );
    // The first version. Without it, restoring the earliest edit would have
    // nothing to go back TO — the state the page was created in.
    await this.snapshot(saved, 'saved', null, author);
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

    const copy = await this.create(
      { title: `${original.title} copy`, body: original.body },
      null,
      {},
      original.id,
    );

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
    patch: {
      title?: string;
      body?: string;
      handle?: string;
      templateSuffix?: string | null;
      /** `false` leaves no redirect behind a moved handle. Absent leaves one. */
      createRedirect?: boolean;
      /** Only the fields that changed, by `namespace.key`. Null clears one. */
      fields?: FieldValues;
    },
    author: string | null,
    right: PublishRight & FieldReader,
  ): Promise<Page & { removedFromBody?: readonly string[] }> {
    const current = await this.get(id);
    assertMayChangeLive(right, reach(current));

    /**
     * Cleaned once, and what it took out is carried back to the caller.
     *
     * A merchant who pastes an embed and gets a page without it will assume the
     * save failed. Saying "we removed an iframe" is the difference between a
     * platform that edited their work and one that hid the edit.
     */
    const cleaned = sanitiseRichText(patch.body ?? '', 'staffContent');

    let handle = current.handle;
    let wanted: WantedHandle | null = null;
    if (patch.handle !== undefined && patch.handle !== current.handle) {
      const asked = await this.wantedHandle(patch.handle);
      // Typed another way, it may be the address the page has.
      if (asked.base !== current.handle) {
        wanted = asked;
        handle = this.toolkit.disambiguate(asked.base, asked.taken);
      }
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
    assertHasContentToShow(shown(next), shown(current));
    const fields = await this.fields?.prepare(id, patch.fields, right);
    const write = (address: string) => this.stored({ ...next, handle: address }, expectedVersion, fields);
    const saved = await (wanted ? writeNamed(wanted, write) : write(handle));

    if (saved.handle !== current.handle) {
      await rememberHandle(this.earlier, right, { kind: 'page', was: current.handle, subjectId: id });
    }

    /**
     * A handle change leaves a redirect behind.
     *
     * Every link to the old address — a share, a menu entry, a search result —
     * points at nothing the moment the handle moves, and the merchant who
     * renamed it has no way to know. The storefront has read `url_redirects`
     * since it was built; this is the write that was missing.
     */
    if (this.redirects && mayPublish(right) && patch.createRedirect !== false) {
      const redirect = redirectForHandleChange(
        '' as never,
        'pages',
        current.handle,
        saved.handle,
        this.now(),
      );
      if (redirect) await this.redirects.record(redirect);
    }

    /**
     * A translation is only as current as its source (**B53-005**).
     *
     * Off what actually moved, not off what was posted: a save that only
     * changed the template suffix leaves every language's copy alone, and a
     * badge that appears anyway is one merchants learn to ignore.
     */
    await markTranslationsOutdated(
      { port: this.translations, fields: PAGE_TRANSLATABLE_FIELDS },
      saved.id,
      [
        ...(current.title !== saved.title ? ['title'] : []),
        ...(current.body !== saved.body ? ['body'] : []),
        ...(current.handle !== saved.handle ? ['handle'] : []),
      ],
    );

    /**
     * The version is written AFTER the save succeeded.
     *
     * Writing it first would leave a version of content that a failed optimistic
     * check means was never stored — a merchant restoring it would be restoring
     * to a state the page never had.
     */
    const fieldsMoved = fields !== undefined && fieldsMove(fields);
    if (fieldsMoved || contentChanged(current, saved)) await this.snapshot(saved, 'saved', null, author);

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
    await this.announceEdit(saved);
    return { ...saved, removedFromBody };
  }


  /**
   * Writes one saved version.
   *
   * Failure here must not fail the merchant's save. Losing a version entry is a
   * gap in a history; refusing the save because the history could not be
   * written would lose the work itself, which is the larger harm by a distance.
   * It is logged rather than swallowed silently.
   */
  private async snapshot(
    page: Page,
    reason: 'saved' | 'restored',
    restoredFromVersion: number | null,
    author: string | null,
  ): Promise<void> {
    if (!this.revisions) return;
    try {
      const authorName = author && this.authorName ? await this.authorName(author) : null;
      await this.revisions.append({
        pageId: page.id,
        pageVersion: page.version,
        title: page.title,
        body: page.body,
        customFields: (await this.fields?.snapshot(page.id)) ?? null,
        authorName,
        reason,
        restoredFromVersion,
      });
    } catch (error) {
      console.warn(`[content] could not save a version of page ${page.id}:`, error);
    }
  }

  /** The page, its own fields and what lists know of them, or none of the three. */
  private stored(next: Page, expectedVersion: number, fields: PreparedFields | undefined): Promise<Page> {
    return this.index.saving({ kind: 'page' }, next.id, async () => {
      const saved = await this.repository.update(next, expectedVersion);
      if (fields) await this.fields!.write(next.id, fields);
      return saved;
    });
  }

  /** The saved versions of a page, newest first. */
  async revisionsFor(id: string, limit = 25): Promise<readonly WithFields<PageRevision>[]> {
    await this.get(id);
    return withFieldValues((await this.revisions?.list(id, limit)) ?? [], this.fields);
  }

  /**
   * Puts an earlier version's content back, as a new save.
   *
   * Deliberately NOT a rewrite of the page's past. The restore is itself
   * versioned, so the state being left is still there afterwards and a merchant
   * who restores the wrong version can come back the way they went — which is
   * what makes the button safe enough to press.
   *
   * Title, body and the store's own fields. A revision does not carry the handle, so restoring
   * cannot silently move a page's URL out from under every link to it, and it
   * does not carry status, so restoring old wording cannot republish a page the
   * merchant has since taken down.
   */
  async restoreRevision(
    id: string,
    revisionId: string,
    author: string | null,
    right: PublishRight & FieldReader,
  ): Promise<Page & { readonly fieldsKept: readonly string[] }> {
    const page = await this.get(id);
    assertMayChangeLive(right, reach(page));
    const revision = this.revisions ? await this.revisions.find(id, revisionId) : null;
    if (!revision) throw new PageRevisionNotFoundError(revisionId);

    const next: Page = {
      ...page,
      title: revision.title,
      // A version may be older than today's rules for what a body may hold.
      body: sanitiseRichText(revision.body, 'staffContent').html,
      version: page.version + 1,
    };

    assertPageValid(next);
    assertHasContentToShow(shown(next), shown(page));
    const fields = await this.fields?.prepareRestore(id, revision.customFields, right);
    const saved = await this.stored(next, page.version, fields);
    await this.snapshot(saved, 'restored', revision.pageVersion, author);
    await this.toolkit.recordTimeline({
      ownerId: saved.id,
      message: `page "${saved.title}" restored to version ${revision.pageVersion}`,
      changes: [{ field: 'body', from: page.body, to: saved.body }],
    });
    await this.announceEdit(saved);
    return { ...saved, fieldsKept: fields?.kept ?? [] };
  }

  /** A cached copy of a published page is wrong the moment it is edited. */
  private async announceEdit(page: Page): Promise<void> {
    await this.toolkit.emit(CONTENT_EVENTS.pageUpdated, { pageId: page.id, handle: page.handle });
  }

  /**
   * Publishing stamps the date the FIRST time only.
   *
   * A page can be republished after edits, and the original date is kept —
   * "posted on" refers to when the page appeared, and moving it every time
   * someone fixes a typo is a lie about the page.
   */
  async setStatus(
    id: string,
    expectedVersion: number,
    status: Page['status'],
    right: PublishRight,
  ): Promise<Page> {
    if (!mayPublish(right)) throw publishNotAllowed();
    const current = await this.get(id);
    if (current.status === status) return current;

    const next: Page = {
      ...current,
      status,
      publishedAt:
        status === 'published' ? (current.publishedAt ?? this.toolkit.now()) : current.publishedAt,
      /**
       * Publishing clears any promise to publish, in the SAME write.
       *
       * Two writes would leave a window where a page is published and still
       * due, and the scheduler running in that window would publish it again.
       * The domain refuses the combination outright, so this is also what keeps
       * `assertPageValid` satisfied.
       */
      scheduledAt: status === 'published' ? null : current.scheduledAt,
      version: current.version + 1,
    };

    assertPageValid(next);
    assertHasContentToShow(shown(next), shown(current));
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

  /**
   * Promises to publish a page at a moment.
   *
   * Refused in the past, because a schedule that has already gone by is either
   * a typo or an intent to publish now — and the second is a button that
   * already exists. Refused on a published page for the same reason the domain
   * refuses it: there is nothing left to promise.
   *
   * `null` cancels, which is the same call rather than a second endpoint: a
   * merchant clearing the date is un-scheduling, and two paths for one act is
   * how they drift.
   */
  async schedule(
    id: string,
    expectedVersion: number,
    at: Date | null,
    right: PublishRight,
  ): Promise<Page> {
    if (!mayPublish(right)) throw publishNotAllowed();
    const current = await this.get(id);

    if (at !== null) {
      if (current.status === 'published') {
        throw new ContentInvariantError(
          'scheduledAt',
          'that page is already published — there is nothing left to schedule',
          'content.error.alreadyVisible',
        );
      }
      if (at.getTime() <= this.now().getTime()) {
        throw new ContentInvariantError(
          'scheduledAt',
          'that moment has already passed — pick a future one, or publish it now',
          'content.error.pastDate',
        );
      }
    }

    const next: Page = { ...current, scheduledAt: at, version: current.version + 1 };
    assertPageValid(next);
    assertHasContentToShow(shown(next), shown(current));
    const saved = await this.repository.update(next, expectedVersion);

    await this.toolkit.recordTimeline({
      ownerId: saved.id,
      message:
        at === null
          ? `page "${saved.title}" is no longer scheduled`
          : `page "${saved.title}" scheduled to publish ${at.toISOString()}`,
      changes: [{ field: 'scheduledAt', from: current.scheduledAt, to: at }],
    });
    return saved;
  }

  /**
   * Publishes everything whose moment has come, for the store in context.
   *
   * The scheduler calls this. It reads through the repository rather than
   * writing statuses directly so a scheduled publish and a merchant pressing
   * Publish do exactly the same thing — the same invariants, the same timeline
   * entry, the same event for the sitemap to hear.
   */
  async publishDue(): Promise<readonly Page[]> {
    const due = await this.repository.dueForPublish(this.now());
    const published: Page[] = [];

    for (const page of due) {
      try {
        // The promise is cleared in the same write as the status — see
        // `setStatus`. A page that published but kept its promise would be
        // found due again on the next tick.
        published.push(await this.setStatus(page.id, page.version, 'published', BY_PLATFORM));
      } catch (error) {
        /**
         * A stale version is not a failure — it is the CLAIM working.
         *
         * `update` carries `AND version = expectedVersion`, so when two
         * schedulers (or a scheduler and a merchant pressing Publish) reach the
         * same due page, exactly one write affects a row and the other affects
         * none. That is what makes a second API process safe without a
         * transaction or `SKIP LOCKED`: the row is claimed by the predicate.
         *
         * Logging it as an error would fill an operator's log with alarming
         * lines describing the mechanism doing its job, which is how people
         * learn to ignore logs.
         */
        if (error instanceof Error && error.name === 'StaleWriteError') continue;

        // Anything else is real and worth seeing.
        console.warn(`[content] could not publish scheduled page ${page.id}:`, error);
      }
    }

    return published;
  }

  async delete(id: string, right: PublishRight): Promise<void> {
    const page = await this.get(id);
    assertMayChangeLive(right, reach(page));
    await this.index.removing({ kind: 'page' }, id, () => this.repository.softDelete(id));
    await this.toolkit.emit(CONTENT_EVENTS.pageDeleted, {
      pageId: id,
      handle: page.handle,
      wasVisible: page.status === 'published',
    });
    // Unpublishing is what a reader sees happen, so that is announced too.
    if (page.status === 'published') {
      await this.toolkit.emit(CONTENT_EVENTS.pageUnpublished, { pageId: id, handle: page.handle });
    }
  }

  /** One action over many pages, answered per page as it is for posts. */
  async bulk(
    action: PageBulkAction,
    ids: readonly string[],
    right: PublishRight,
  ): Promise<BulkResult> {
    return eachOf(ids, async (id) => {
      if (action === 'delete') return this.delete(id, right);
      const page = await this.get(id);
      const status = action === 'publish' ? 'published' : 'draft';
      if (page.status !== status) await this.setStatus(id, page.version, status, right);
      // A scheduled page is a draft already. Hiding it means it stays hidden.
      else if (status === 'draft' && page.scheduledAt) await this.schedule(id, page.version, null, right);
    });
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
/**
 * The fields a Policy may be translated in (**B56-004**, settled in Batch 64).
 *
 * Derived from the resource now, like every other entity's, because the
 * resource finally says what is true: a policy's `handle` is **not**
 * translatable and never will be (**B63-004**).
 *
 * The reason is what a policy IS. Five entities earned a translated address in
 * Batches 58–63 because their handles are merchant text — a product called
 * `linen-shirt` is called `chemise-en-lin` in French because a person decided
 * so. A policy's handle is derived from a closed six-value kind vocabulary
 * this platform owns: nobody typed `refund-policy`, and there is no French for
 * a platform constant that would not be this platform inventing legal-page
 * slugs in every language a merchant might enable. `/policies/refund-policy`
 * is also the address the checkout, the theme's `shop.refund_policy` and a
 * payment provider's compliance check already hold.
 *
 * So the address is the same in every language, and only what the shopper
 * READS — the title and the body — changes. A merchant who wants a French URL
 * has a page (translatable handle since Batch 61) or a redirect rule.
 */
export const POLICY_TRANSLATABLE_FIELDS: readonly string[] = policyResource.fields
  .filter((field) => field.translatable)
  .map((field) => field.name);

/** Both sides of the panel as they are read, whenever they were written. */
const inParagraphs = (translations: EntityTranslations): EntityTranslations => ({
  ...translations,
  entries: translations.entries.map((entry) =>
    entry.field === 'body'
      ? { ...entry, source: withParagraphs(entry.source), value: withParagraphs(entry.value) }
      : entry,
  ),
});

export class PolicyService {
  constructor(
    private readonly repository: {
      all(): Promise<readonly Policy[]>;
      findByKind(kind: PolicyKind): Promise<Policy | null>;
      insert(policy: Policy): Promise<Policy>;
      update(policy: Policy, expectedVersion: number): Promise<Policy>;
    },
    private readonly toolkit: ToolkitPorts,
    /** This policy's other languages, and which ones the store publishes in. */
    private readonly translations?: TranslationPort,
    private readonly storeLocales?: StoreLocalesPort,
    /** The store pages keep their saved versions in. A policy's are under its own id. */
    private readonly revisions?: PageRevisionPort,
    private readonly authorName?: AuthorNamePort,
  ) {}

  /**
   * A policy in one of the store's other languages (**B56-004**).
   *
   * Addressed by KIND, like everything else about a policy: there is one refund
   * policy per store, and a merchant thinks in "our refund policy" rather than
   * in row ids.
   *
   * **A policy that has not been written cannot be translated**, and that is
   * the honest answer rather than an empty form: it has no row, so there is no
   * owner to hang a translation on, and a French refund policy for a shop that
   * has no refund policy would be a page nothing links to. The refusal says so
   * in the merchant's own language (§9.24).
   */
  async translationsFor(kind: string, locale?: string | null): Promise<EntityTranslations> {
    const policy = await this.written(kind);
    return inParagraphs(await readTranslations(this.translationSubject(policy), policy.id, locale));
  }

  async saveTranslations(
    kind: string,
    locale: string,
    values: Readonly<Record<string, string>>,
    right: PublishRight,
    revisions?: TranslationRevisions,
  ): Promise<EntityTranslations> {
    assertMayChangeLive(right, 'always');
    const policy = await this.written(kind);
    const cleaned = cleanTranslatedBody(values);
    return inParagraphs(
      await writeTranslations(this.translationSubject(policy), policy.id, locale, {
        ...values,
        ...(cleaned.body === undefined ? {} : { body: withParagraphs(cleaned.body) }),
      }, revisions),
    );
  }

  /**
   * The stored policy, or a refusal naming what is missing.
   *
   * `list` answers with all six kinds whether or not they exist, which is right
   * for a screen — it is how a merchant learns which they have not written. It
   * is wrong here: a blank has `id: ''`, and writing a translation against an
   * empty owner id would put rows in the table that belong to nothing.
   */
  private async written(kind: string): Promise<Policy> {
    if (!isPolicyKind(kind)) {
      /**
       * The same answer the sibling route already gives.
       *
       * `PolicyInvalidError` carries no status, so it reached the generic
       * mapper as a **500** — an unknown kind reported as a server fault. The
       * PATCH route beside this one has always answered 404 for exactly this,
       * and two answers to one question is how a client learns to guess. No
       * catalogue key: the set of kinds is closed and no screen can produce
       * this, so it is an API-shape error rather than something a merchant
       * reads (§9.24).
       */
      throw Object.assign(new Error(`"${kind}" is not a policy this platform knows.`), {
        status: 404,
        code: 'not_found',
      });
    }

    const policy = await this.repository.findByKind(kind);
    if (!policy) {
      throw Object.assign(
        new Error(`The ${POLICY_SHAPES[kind].label.toLowerCase()} has not been written yet.`),
        {
          status: 422,
          code: 'validation_failed',
          reason: 'policy.notWritten',
          /**
           * The KIND, not the English label (**B57-005**).
           *
           * The first version interpolated `POLICY_SHAPES[kind].label` — "Refund
           * policy" — into a sentence a French admin then rendered from its own
           * catalogue, producing "La Refund policy n'a pas encore été rédigée".
           * A parameter that carries English defeats the whole point of
           * carrying a key (§4.9.4): the screen looks up the policy's name in
           * the reader's language and interpolates that.
           */
          params: { kind },
          pointer: 'policy',
        },
      );
    }
    return policy;
  }

  private translationSubject(policy: Policy): TranslationSubject {
    return {
      port: this.translations,
      storeLocales: this.storeLocales,
      fields: POLICY_TRANSLATABLE_FIELDS,
      source: (field) => {
        const value = (policy as unknown as Record<string, unknown>)[field];
        return typeof value === 'string' ? value : '';
      },
      entity: 'policies',
    };
  }

  /** All six kinds, each with whatever the merchant has written. */
  async list(): Promise<readonly (Policy & { published: boolean; purpose: string })[]> {
    const written = new Map((await this.repository.all()).map((policy) => [policy.policyType, policy]));

    return POLICY_KINDS.map((kind) => {
      const existing = written.get(kind);
      const policy: Policy = existing ?? { ...blankPolicy(kind), id: '', version: 0 };
      return {
        ...policy,
        // Typed as plain text before policies had an editor.
        body: withParagraphs(policy.body),
        published: isPolicyPublished(policy),
        purpose: POLICY_SHAPES[kind].purpose,
      };
    });
  }

  /**
   * `input.version` is the one the writer read; 0 for a policy nobody has
   * written. Another than the stored one is refused, and so is none at all:
   * their text would replace words they have never seen.
   */
  async save(
    kind: PolicyKind,
    input: { version: number; title?: string; body?: string },
    right: PublishRight,
    author: string | null = null,
  ): Promise<Policy> {
    // Visitors read a policy as it was last saved: it has no draft.
    assertMayChangeLive(right, 'always');
    if (!isPolicyKind(kind)) {
      throw new PolicyInvalidError(`"${kind}" is not a policy this platform knows.`);
    }

    const existing = await this.repository.findByKind(kind);
    const seen = existing?.version ?? 0;
    if (input.version !== seen) throw new StaleWriteError('Policy', existing?.id ?? kind, input.version, seen);
    const base = existing ?? { ...blankPolicy(kind), id: this.toolkit.newId(), version: 0 };

    return this.store(base, {
      ...base,
      title: input.title === undefined ? base.title : input.title.trim(),
      // A policy is rendered by the theme the same way a page is.
      body:
        input.body === undefined
          ? base.body
          : withParagraphs(sanitiseRichText(input.body, 'staffContent').html),
    }, author);
  }

  /** The saved versions of a policy, newest first. None for one nobody has written. */
  async revisionsFor(kind: string, limit = 25): Promise<readonly PageRevision[]> {
    const policy = isPolicyKind(kind) ? await this.repository.findByKind(kind) : null;
    const versions = policy ? ((await this.revisions?.list(policy.id, limit)) ?? []) : [];
    // As `list` reads the policy itself, so the two can be compared.
    return versions.map((version) => ({ ...version, body: withParagraphs(version.body) }));
  }

  /** Puts an earlier version's words back, as a new save: what is left stays in the list. */
  async restoreRevision(
    kind: string,
    revisionId: string,
    right: PublishRight,
    author: string | null = null,
  ): Promise<Policy> {
    assertMayChangeLive(right, 'always');
    const policy = await this.written(kind);
    const revision = await this.revisions?.find(policy.id, revisionId);
    if (!revision) throw new PageRevisionNotFoundError(revisionId, 'policy');
    return this.store(policy, {
      ...policy,
      title: revision.title,
      // A version may be older than today's rules for what a body may hold.
      body: withParagraphs(sanitiseRichText(revision.body, 'staffContent').html),
    }, author, revision.pageVersion);
  }

  private async store(base: Policy, wanted: Policy, author: string | null, restoredFrom: number | null = null): Promise<Policy> {
    const next = { ...wanted, version: base.version + 1 };
    assertPolicyValid(next);
    // Written before versions were kept: these words are in no list yet.
    const first = base.version > 0 && (await this.revisions?.list(base.id, 1))?.length === 0;
    const saved = base.version > 0 ? await this.repository.update(next, base.version) : await this.first(next);
    if (first) await this.snapshot(base, null, null);
    await this.snapshot(saved, author, restoredFrom);

    /**
     * A translation is only as current as its source (**B56-004**).
     *
     * A policy is the text a shopper is told they are agreeing to, so a French
     * refund policy that describes terms the merchant has since rewritten is
     * the case "needs review" exists for.
     */
    await markTranslationsOutdated(
      { port: this.translations, fields: POLICY_TRANSLATABLE_FIELDS },
      saved.id,
      [
        ...(base.title !== saved.title ? ['title'] : []),
        ...(base.body !== saved.body ? ['body'] : []),
      ],
    );

    /**
     * The timeline records the transition a merchant will ask about later:
     * "when did our refund policy go live on the site".
     */
    const { label } = POLICY_SHAPES[saved.policyType];
    const was = isPolicyPublished(base);
    const now = isPolicyPublished(saved);
    await this.toolkit.recordTimeline({
      ownerId: saved.id,
      message:
        was !== now
          ? now
            ? `${label} published to the storefront`
            : `${label} emptied — the storefront stops linking to it`
          : restoredFrom === null
            ? `${label} edited`
            : `${label} restored to version ${restoredFrom}`,
      changes: [],
    });

    return saved;
  }

  /** Two people may write the same policy for the first time. The second is told, as after any other save. */
  private async first(policy: Policy): Promise<Policy> {
    try {
      return await this.repository.insert(policy);
    } catch (error) {
      const other = await this.repository.findByKind(policy.policyType);
      if (other) throw new StaleWriteError('Policy', other.id, 0, other.version);
      throw error;
    }
  }

  /** A gap in the list is a smaller loss than a refused save, so this never refuses one. */
  private async snapshot(policy: Policy, author: string | null, restoredFromVersion: number | null): Promise<void> {
    if (!this.revisions) return;
    try {
      await this.revisions.append({
        pageId: policy.id,
        pageVersion: policy.version,
        title: policy.title,
        body: policy.body,
        customFields: null,
        authorName: author && this.authorName ? await this.authorName(author) : null,
        reason: restoredFromVersion === null ? 'saved' : 'restored',
        restoredFromVersion,
      });
    } catch (error) {
      console.warn(`[content] could not save a version of policy ${policy.id}:`, error);
    }
  }
}

/** How many entries a chooser shows, and how many it looks through for a name. */
const CHOICES = 50;
const SEARCHED = 500;


const labelOf = (definition: MetaobjectDefinition, entry: MetaobjectEntry): EntryLabel => ({
  id: entry.id,
  contentTypeId: definition.id,
  name: entryDisplayName(definition, entry),
  status: entry.status,
});

export class MetaobjectService {
  constructor(
    private readonly definitions: DefinitionRepository,
    private readonly entries: EntryRepository,
    private readonly toolkit: ToolkitPorts,
    /** Whether this store's own library holds that file. */
    private readonly fileHere: (fileId: string) => Promise<boolean>,
    private readonly extras: EntryExtras = NO_EXTRAS,
    /** For fields that point at a page, a post or a blog, or take only some files. */
    private readonly pointed: Partial<Pick<ReferenceLookups, 'records' | 'file'>> = {},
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

  /** By its key, which is in the address of its screens, or by its id. */
  async definitionAt(key: string): Promise<MetaobjectDefinition> {
    return (await this.definitions.findByType(key)) ?? this.getDefinition(key);
  }

  async createDefinition(input: {
    type: string;
    name: string;
    description?: string | null;
    fields: readonly MetaobjectFieldDefinition[];
    displayNameKey?: string | null;
    settings?: Partial<ContentTypeSettings>;
  }): Promise<MetaobjectDefinition> {
    if ((await this.definitions.count()) >= CONTENT_TYPE_LIMITS.types) {
      throw new ContentInvariantError('type', 'this store has as many content types as it can', 'content.error.typeLimit', { max: CONTENT_TYPE_LIMITS.types });
    }
    if (await this.definitions.findByType(input.type)) {
      throw new ContentInvariantError('type', `"${input.type}" is already defined in this store`, 'content.error.typeTaken', { type: input.type });
    }

    const definition: MetaobjectDefinition = {
      id: this.toolkit.newId(),
      type: input.type,
      name: input.name,
      description: input.description ?? null,
      fields: input.fields,
      displayNameKey: input.displayNameKey ?? input.fields.find(({ type }) => canNameEntry(type))?.key ?? null,
      hiddenFields: [],
      settings: { ...NEW_CONTENT_TYPE, ...input.settings },
      version: 1,
    };

    assertDefinitionValid(definition);
    assertFieldCount(definition.fields, 0);
    await this.assertSettings(definition, null);
    await this.assertTargetsHere(definition.fields, []);
    const saved = await this.extras.index.typeChanged(definition.id, () => this.definitions.insert(definition));
    await this.toolkit.emit(CONTENT_EVENTS.definitionCreated, typeIdentity(saved));
    return saved;
  }

  /**
   * Changing a definition must not invalidate what is already stored, so
   * changing a field's type or adding a required one is refused while entries
   * exist. A field that is removed is hidden: entries keep what they hold in it,
   * and adding the same key again brings those values back.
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
      settings?: Partial<ContentTypeSettings>;
      /** `false` leaves nothing behind at a moved address. Absent leaves redirects. */
      createRedirects?: boolean;
    },
    actor: PublishRight,
  ): Promise<MetaobjectDefinition> {
    const current = await this.getDefinition(id);

    const fields = patch.fields ?? current.fields;
    const gone = current.fields.filter(({ key }) => !fields.some((field) => field.key === key));
    let hiddenFields = current.hiddenFields;
    let retyped: readonly FieldTypeChange[] = [];
    if (patch.fields) {
      assertFieldCount(patch.fields, current.fields.length);
      const entryCount = await this.entries.countFor(id);
      if (entryCount > 0) assertFieldsCompatible([...current.fields, ...hiddenFields], patch.fields, entryCount);
      if (entryCount > 0) retyped = fieldTypeChanges([...current.fields, ...hiddenFields], patch.fields);
      hiddenFields =
        entryCount > 0 ? [...hiddenFields.filter(({ key }) => !fields.some((field) => field.key === key)), ...gone] : [];
    }

    const next: MetaobjectDefinition = {
      ...current,
      name: patch.name ?? current.name,
      description: patch.description === undefined ? current.description : patch.description,
      fields,
      hiddenFields,
      displayNameKey:
        patch.displayNameKey === undefined ? current.displayNameKey : patch.displayNameKey,
      settings: { ...settingsWithout(current.settings, gone), ...patch.settings },
      version: current.version + 1,
    };

    if (changesWhatReadersSee(current, next) || (await this.bringsBackValues(current, next, actor))) {
      await this.assertMayChangeType(id, actor);
    }
    assertDefinitionValid(next);
    await this.assertSettings(next, current);
    await this.assertTargetsHere(next.fields, current.fields);
    const saved = await this.extras.index.typeChanged(id, () =>
      retyped.length > 0 ? this.retype(next, expectedVersion, retyped) : this.definitions.update(next, expectedVersion),
    );
    const said = typeTexts(saved);
    const reworded = [...typeTexts(current)].filter(([key, words]) => said.get(key) !== words).map(([key]) => key);
    if (reworded.length > 0) await this.extras.languages.outdated('type', id, reworded);
    await this.toolkit.emit(CONTENT_EVENTS.definitionUpdated, {
      ...typeIdentity(saved),
      previousAddress: current.settings.address,
      hadPages: publishesPages(current.settings),
      hasPages: publishesPages(saved.settings),
      createRedirects: patch.createRedirects !== false,
    });
    return saved;
  }

  /** Whether a field put back shows readers what published entries still hold in it. */
  private async bringsBackValues(before: MetaobjectDefinition, after: MetaobjectDefinition, actor: PublishRight): Promise<boolean> {
    if (mayPublish(actor)) return false;
    for (const { key } of before.hiddenFields) {
      if (after.fields.some((field) => field.key === key) && (await this.entries.countPublishedHolding(before.id, key)) > 0) return true;
    }
    return false;
  }

  /** What readers have, or will have, of a type through its entries. */
  async reachOfType(id: string): Promise<ReturnType<typeof entryReach>> {
    return this.entries.reachOf(id, this.extras.now());
  }

  /** Asked before anything readers would see of a type is changed or destroyed. */
  async assertMayChangeType(id: string, actor: PublishRight): Promise<void> {
    await assertMayReshape(actor, () => this.reachOfType(id));
  }

  private async retype(
    next: MetaobjectDefinition,
    expectedVersion: number,
    changes: readonly FieldTypeChange[],
  ): Promise<MetaobjectDefinition> {
    const misfits = await this.entries.changeFieldTypes(next, expectedVersion, changes);
    if (!misfits) return next;
    const field = next.fields.find(({ key }) => key === misfits.key)?.name ?? misfits.key;
    throw new ContentInvariantError(
      'fields',
      `"${field}" holds a value that does not fit the new kind in ${misfits.count} entries, so nothing was changed`,
      'content.error.fieldValuesDoNotFit',
      { field, count: misfits.count },
    );
  }

  /** Fields taken off a type, and how many entries still hold a value in each. */
  async hiddenFields(id: string) {
    const { hiddenFields } = await this.getDefinition(id);
    return Promise.all(
      hiddenFields.map(async ({ key, name, type }) => ({
        key,
        name,
        type,
        records: await this.entries.countHolding(id, key),
        /** Of those, the ones readers would see it in at once if it were put back. */
        published: await this.entries.countPublishedHolding(id, key),
      })),
    );
  }

  /**
   * Destroys what a removed field still holds. Asked with the number of entries
   * somebody was shown. No theme and no index sees a hidden field, so neither is told.
   */
  /** Which removed fields had their values destroyed, by whom and when. */
  async fieldErasures(id: string): Promise<readonly FieldErasure[]> {
    await this.getDefinition(id);
    return this.extras.erasures.of([id]);
  }

  async eraseHiddenField(id: string, key: string, recordsSeen: number, actor: PublishRight): Promise<void> {
    const definition = await this.getDefinition(id);
    const field = definition.hiddenFields.find((one) => one.key === key);
    if (!field) throw new ContentNotFoundError('removed field', key);
    await this.assertMayChangeType(id, actor);
    const count = await this.entries.countHolding(id, key);
    if (count !== recordsSeen) throw heldByOthers(count);

    // Written down first: nothing may be destroyed without a trace of who did it.
    await this.extras.erasures.record(id, field.name, count);
    // The values first: a field still listed can be erased again, one no longer listed cannot.
    await this.entries.eraseValues(id, key);
    await this.definitions.update(
      { ...definition, hiddenFields: definition.hiddenFields.filter((field) => field.key !== key), version: definition.version + 1 },
      definition.version,
    );
    // A save that began before the field left the list may have written its value back.
    await this.entries.eraseValues(id, key);
  }

  /**
   * Removes a type with everything in it.
   *
   * Whoever asks says how many entries they were shown. A number that is no
   * longer right is refused with the right one, so nobody deletes entries they
   * did not know about.
   */
  async deleteDefinition(id: string, entriesSeen: number, actor: PublishRight): Promise<void> {
    const definition = await this.getDefinition(id);
    await this.assertMayChangeType(id, actor);
    const count = await this.entries.countFor(id);
    if (count !== entriesSeen) {
      throw new ContentInvariantError('entries', `this type has ${count} entries`, 'content.error.typeInUse', { count });
    }
    await this.extras.index.typeChanged(id, async () => {
      await this.definitions.softDelete(id);
      await this.entries.softDeleteAllOf(id);
    });
    await this.toolkit.emit(CONTENT_EVENTS.definitionDeleted, {
      ...typeIdentity(definition),
      hadPages: publishesPages(definition.settings),
      entries: count,
    });
  }

  private async assertSettings(next: MetaobjectDefinition, before: MetaobjectDefinition | null): Promise<void> {
    assertSettingsValid(next);
    const { address } = next.settings;
    if (address === null || address === before?.settings.address) return;
    if (isReservedPageHandle(address)) {
      throw new ContentInvariantError('settings.address', 'is reserved by the storefront', 'content.error.handleReserved', { handle: address });
    }
    const other = await this.definitions.findByAddress(address);
    const taken = other && other.id !== next.id ? other.name : await this.extras.addresses.takenBy(address, next.id);
    if (taken !== null) {
      throw new ContentInvariantError('settings.address', 'is already in use', 'content.error.typeAddressTaken', { address, name: taken });
    }
  }

  /** An entry field says which type of entry, and only one this store has. */
  private async assertTargetsHere(
    fields: readonly MetaobjectFieldDefinition[],
    before: readonly MetaobjectFieldDefinition[],
  ): Promise<void> {
    for (const field of fields) {
      const allowed = field.rules?.contentTypeIds ?? [];
      const known = before.find(({ key }) => key === field.key)?.rules?.contentTypeIds ?? [];
      for (const id of allowed) {
        if (known.includes(id) || (await this.definitions.findById(id))) continue;
        throw new ContentInvariantError('fields', `"${field.name}" names a content type this store does not have`, 'content.error.fieldContentType', { field: field.name });
      }
      if (!holdsEntries(field.type)) continue;
      const target = field.contentTypeId ?? null;
      const was = before.find(({ key, type }) => key === field.key && type === field.type);
      // Fields made before the question was asked stay editable without an answer.
      if (was && (was.contentTypeId ?? null) === target) continue;
      if (target === null || !(await this.definitions.findById(target))) {
        throw new ContentInvariantError('fields', `"${field.name}" must name the content type its entries come from`, 'content.error.fieldContentType', { field: field.name });
      }
    }
  }

  // --- entries ---------------------------------------------------------------

  async listEntries(
    definitionId: string,
    query: ListQuery,
    narrowed?: Omit<ListRefinement, 'query'>,
  ): Promise<{ definition: MetaobjectDefinition; entries: Connection<MetaobjectEntry>; total: number }> {
    const definition = await this.getDefinition(definitionId);
    const [entries, total] = await Promise.all([
      this.entries.listFor(definitionId, query, narrowed),
      this.entries.countFor(definitionId),
    ]);
    return { definition, entries, total };
  }

  /** What these entries are called. One that is not this store's is left out. */
  async labels(ids: readonly string[]): Promise<readonly EntryLabel[]> {
    const entries = await this.entries.withIds(ids);
    const types = new Map<string, MetaobjectDefinition>();
    for (const id of new Set(entries.map((entry) => entry.definitionId))) {
      const definition = await this.definitions.findById(id);
      if (definition) types.set(id, definition);
    }
    return entries.flatMap((entry) => {
      const definition = types.get(entry.definitionId);
      return definition ? [labelOf(definition, entry)] : [];
    });
  }

  /**
   * Entries of one type to choose from, narrowed by name.
   *
   * A name is matched among the entries changed most recently, and by the
   * handle an entry was first given among all of them, so a large type stays
   * findable without reading all of it.
   */
  async choices(definitionId: string, search: string): Promise<readonly EntryLabel[]> {
    const definition = await this.getDefinition(definitionId);
    const term = search.trim().toLowerCase();
    if (term === '') {
      return (await this.entries.newestOf(definitionId, CHOICES)).map((entry) => labelOf(definition, entry));
    }
    const recent = (await this.entries.newestOf(definitionId, SEARCHED))
      .map((entry) => labelOf(definition, entry))
      .filter((label) => label.name.toLowerCase().includes(term));
    const handle = this.toolkit.slugify(term);
    const named = handle === '' ? [] : await this.entries.newestOf(definitionId, CHOICES, handle);
    const found = new Map([...recent, ...named.map((entry) => labelOf(definition, entry))].map((label) => [label.id, label]));
    return [...found.values()].slice(0, CHOICES);
  }

  async getEntry(id: string): Promise<{ definition: MetaobjectDefinition; entry: MetaobjectEntry }> {
    const entry = await this.entries.findById(id);
    if (!entry) throw new ContentNotFoundError('metaobject entry', id);
    return { definition: await this.getDefinition(entry.definitionId), entry };
  }

  findEntries(ids: readonly string[]): Promise<readonly MetaobjectEntry[]> {
    return this.entries.withIds(ids);
  }

  entriesAt(definitionId: string, handles: readonly string[]): Promise<readonly MetaobjectEntry[]> {
    return this.entries.withHandles(definitionId, handles);
  }

  async createEntry(input: {
    definitionId: string;
    handle?: string;
    values: Record<string, unknown>;
    templateSuffix?: string | null;
    seo?: TypedListing;
  } & EntryVisibility & FromAnImport & { readonly id?: string }, actor: EntryActor, copied: MetaobjectEntry['values'] = {}): Promise<MetaobjectEntry> {
    const definition = await this.getDefinition(input.definitionId);
    const listing = input.seo && this.listingWith(EMPTY_SEO, input.seo);

    const draft: MetaobjectEntry = {
      id: input.id ?? this.toolkit.newId(),
      definitionId: definition.id,
      handle: 'pending',
      values: await entryValues(definition, input),
      status: 'draft',
      publishedAt: null,
      announcedAt: null,
      authorUserId: actor.userId,
      authorName: null,
      templateSuffix: input.templateSuffix ?? null,
      displayName: null,
      searchText: null,
      version: 1,
    };
    const settled = withEntryVisibility(draft, input, null, this.extras.now());
    assertMayMove(draft, settled, actor);

    // Before a handle is derived: naming a record we are about to reject would
    // consume a handle from the store's namespace for nothing.
    await this.assertReferencesHere(definition, draft.values, copied, actor);

    const wanted = await this.wantedEntryHandle(definition, input.handle?.trim() || entryDisplayName(definition, draft));

    if (input.checkOnly) return withEntryText(definition, { ...settled, handle: wanted.base });
    const saved = await writeNamed(wanted, (handle) => {
      const entry = withEntryText(definition, { ...settled, handle });
      return this.store(definition, entry, () => this.entries.insert(entry, definition.fields), { before: null, actor });
    });
    if (listing) await writeSeo(this.extras.seo, saved.id, listing, 'content entries');
    await this.toolkit.emit(CONTENT_EVENTS.entryCreated, entryIdentity(definition, saved));
    if (this.isLive(saved)) await this.toolkit.emit(CONTENT_EVENTS.entryPublished, entryIdentity(definition, saved));
    return saved;
  }

  async updateEntry(
    id: string,
    expectedVersion: number,
    patch: {
      values?: Record<string, unknown>;
      templateSuffix?: string | null;
      seo?: TypedListing;
      handle?: string;
      /** `false` leaves no redirect behind a moved handle. Absent leaves one. */
      createRedirect?: boolean;
      /** Puts back what an entry held, whatever today's rules say of it. */
      restoring?: true;
    } & EntryVisibility & FromAnImport,
    actor: EntryActor,
  ): Promise<MetaobjectEntry> {
    const { definition, entry } = await this.getEntry(id);
    this.assertMayChange(entry, actor);
    const listing = patch.seo && this.listingWith(await readSeo(this.extras.seo, id), patch.seo);

    const wanted =
      patch.handle === undefined || patch.handle === entry.handle
        ? null
        : await this.wantedEntryHandle(definition, patch.handle, entry.handle);
    const edited: MetaobjectEntry = {
      ...entry,
      // Values are replaced wholesale rather than merged: a merged patch cannot
      // express clearing a field, and a form that cannot clear a field is a form
      // people work around.
      values: !patch.values
        ? entry.values
        : patch.restoring
          ? patch.values
          : { ...hiddenValues(definition, entry.values), ...(await entryValues(definition, { ...patch, values: patch.values })) },
      templateSuffix: patch.templateSuffix === undefined ? entry.templateSuffix : patch.templateSuffix,
      version: entry.version + 1,
    };
    const settled = withEntryVisibility(edited, patch, entry, this.extras.now());
    const next = withEntryText(definition, settled);
    assertMayMove(entry, next, actor);

    // Taking an entry down must work whatever an earlier version let it hold.
    if (patch.values && !patch.restoring) await this.assertReferencesHere(definition, next.values, entry.values, actor);
    if (patch.checkOnly) return next;
    const write = (handle: string) => {
      const named = withEntryText(definition, { ...settled, handle });
      return this.store(
        definition,
        named,
        () => this.entries.update(named, expectedVersion, definition.fields, entry.handle),
        { before: entry, actor },
      );
    };
    const saved = await (wanted ? writeNamed(wanted, write) : write(entry.handle));
    if (listing) await writeSeo(this.extras.seo, id, listing, 'content entries');
    await this.announce(definition, entry, saved, patch.createRedirect !== false);
    return saved;
  }

  async revisionsFor(id: string, limit = 25): Promise<readonly EntryRevision[]> {
    const { definition } = await this.getEntry(id);
    return (await this.extras.history.list(id, limit)).map((revision) => ({
      ...revision,
      values: shownValues(definition, revision.values),
    }));
  }

  /**
   * Puts a version's values back.
   *
   * The address, the visibility, the date, the template and the listing stay,
   * so a restore can never publish. A value that could not be typed today, by
   * this person, leaves its field as it is; the fields that did are named.
   */
  async restoreRevision(
    id: string,
    revisionId: string,
    actor: EntryActor,
  ): Promise<{ readonly entry: MetaobjectEntry; readonly definition: MetaobjectDefinition; readonly fieldsKept: readonly string[] }> {
    const { definition, entry } = await this.getEntry(id);
    this.assertMayChange(entry, actor);
    const revision = await this.extras.history.find(id, revisionId);
    if (!revision) throw new PageRevisionNotFoundError(revisionId, 'entry');

    const { values, kept } = await restoredValues(definition, entry.values, revision.values, actor, async (field, value) =>
      this.assertReferencesHere({ ...definition, fields: [field] }, { [field.key]: value }, entry.values, actor).then(
        () => true,
        (error: unknown) => {
          if (error instanceof ContentInvariantError) return false;
          throw error;
        },
      ),
    );
    const next = withEntryText(definition, { ...entry, values, version: entry.version + 1 });
    const saved = await this.store(definition, next, () => this.entries.update(next, entry.version, definition.fields), {
      before: entry,
      actor,
      restoredFrom: revision.entryVersion,
    });
    await this.announce(definition, entry, saved);
    return { definition, entry: saved, fieldsKept: kept };
  }

  /**
   * A copy, always a draft, with its listing and without its versions.
   *
   * A field whose values may not repeat starts empty in the copy, unless it has
   * to be filled in; then the refusal says so rather than the copy breaking the rule.
   *
   * `typed` is what somebody wrote over the entry and could not save there: it
   * becomes the copy, under the name they gave it.
   */
  async duplicateEntry(id: string, actor: EntryActor, name?: string, typed: TypedEntry = {}): Promise<MetaobjectEntry> {
    const { definition, entry } = await this.getEntry(id);
    const values = typed.values ? { ...typed.values } : shownValues(definition, entry.values);
    for (const field of definition.fields) {
      const taken = !typed.values || sameValue(values[field.key], entry.values[field.key]);
      if (field.uniqueValues && !field.required && taken) delete values[field.key];
    }
    const naming = definition.fields.find(({ key, type }) => key === definition.displayNameKey && type === 'single_line_text');
    const original = entryDisplayName(definition, entry);
    if (naming && !typed.values && values[naming.key]) values[naming.key] = name?.trim() || `${original} copy`;

    // Checked first, so a refused listing leaves no copy behind.
    const listing = this.listingWith(await readSeo(this.extras.seo, id), typed.seo ?? {});
    const copy = await this.createEntry(
      {
        definitionId: definition.id,
        values,
        templateSuffix: typed.templateSuffix === undefined ? entry.templateSuffix : typed.templateSuffix,
      },
      actor,
      entry.values,
    );
    if (this.extras.seo && JSON.stringify(listing) !== JSON.stringify(EMPTY_SEO)) {
      // Another page's canonical address would tell search engines to ignore the copy.
      await writeSeo(this.extras.seo, copy.id, { ...listing, canonicalUrl: null }, 'content entries');
    }
    return copy;
  }

  private listingWith(before: SeoFields, typed: TypedListing): SeoFields {
    const fields = mergeListing(before, typed);
    // Refused here, before the entry is written, so a save is whole or not at all.
    assertSeoValid(fields);
    return fields;
  }

  private async announce(
    definition: MetaobjectDefinition,
    entry: MetaobjectEntry,
    saved: MetaobjectEntry,
    createRedirect = true,
  ): Promise<void> {
    await this.extras.languages.outdated('entry', entry.id, [
      ...(entry.handle === saved.handle ? [] : ['handle']),
      ...movedKeys(definition, entry.values, saved.values).map(entryTranslationKey),
    ]);
    const wasVisible = this.isLive(entry);
    const what = entryIdentity(definition, saved);
    await this.toolkit.emit(CONTENT_EVENTS.entryUpdated, { ...what, wasVisible, previousHandle: entry.handle, createRedirect });
    if (!wasVisible && this.isLive(saved)) await this.toolkit.emit(CONTENT_EVENTS.entryPublished, what);
    if (wasVisible && !this.isLive(saved)) await this.toolkit.emit(CONTENT_EVENTS.entryUnpublished, what);
  }

  /** A handle nobody else in the type has. Its own old one is free to it. */
  private async wantedEntryHandle(definition: MetaobjectDefinition, wanted: string, own?: string): Promise<WantedHandle> {
    // A name of signs alone leaves nothing to spell an address with: `recipe`, then, and `recipe-2`.
    const base = this.toolkit.slugify(wanted) || (own === undefined ? this.toolkit.slugify(definition.type) : '');
    if (base === '') throw new ContentInvariantError('handle', 'needs letters or digits', 'content.error.entryHandle');
    const taken = await this.entries.takenHandlesFor(definition.id, base);
    return { base, taken: new Set([...taken].filter((handle) => handle !== own)) };
  }

  /**
   * Says that scheduled entries have gone live.
   *
   * Their date alone shows them; this is for everything that waits to hear it.
   * Each row is claimed, so two schedulers announce an entry once.
   */
  async announceDue(): Promise<number> {
    const due = await this.entries.claimNewlyVisible(this.extras.now());
    const types = new Map<string, MetaobjectDefinition | null>();
    for (const entry of due) {
      if (!types.has(entry.definitionId)) types.set(entry.definitionId, await this.definitions.findById(entry.definitionId));
      const definition = types.get(entry.definitionId);
      if (definition) await this.toolkit.emit(CONTENT_EVENTS.entryPublished, entryIdentity(definition, entry));
    }
    return due.length;
  }

  /** Asked before anything about a stored entry changes, its listing and its languages too. */
  assertMayChange(entry: MetaobjectEntry, actor: PublishRight): void {
    assertMayChangeEntry(actor, entry, this.extras.now());
  }

  isLive(entry: MetaobjectEntry): boolean {
    return isEntryLive(entry, this.extras.now());
  }

  /** Every way an entry is stored: with its index, and then as a version. */
  private async store(
    definition: MetaobjectDefinition,
    entry: MetaobjectEntry,
    write: () => Promise<MetaobjectEntry>,
    { before, actor, restoredFrom = null }: { before: MetaobjectEntry | null; actor: EntryActor; restoredFrom?: number | null },
  ): Promise<MetaobjectEntry> {
    const saved = await this.extras.index.saving({ kind: 'entry', typeId: definition.id }, entry.id, write);
    if (before === null || restoredFrom !== null || valuesMoved(definition, before.values, saved.values)) {
      await this.keepVersion(definition, saved, actor, restoredFrom);
    }
    return saved;
  }

  /** Losing a history row must not lose somebody's work; see the post's. */
  private async keepVersion(
    definition: MetaobjectDefinition,
    entry: MetaobjectEntry,
    actor: EntryActor,
    restoredFromVersion: number | null,
  ): Promise<void> {
    try {
      await this.extras.history.record({
        entryId: entry.id,
        entryVersion: entry.version,
        displayName: entry.displayName,
        values: versionValues(definition, entry.values),
        authorName: actor.userId ? publicName(await this.extras.nameOf?.(actor.userId)) : null,
        reason: restoredFromVersion === null ? 'saved' : 'restored',
        restoredFromVersion,
      });
    } catch (error) {
      console.warn(`[content] could not save a version of entry ${entry.id}:`, error);
    }
  }

  /**
   * A field that names a file or another entry may only name this store's own.
   *
   * A reference the entry already holds is left alone, because its target may
   * have been deleted since and the rest of the entry must stay editable. The
   * answer for another store's id is the one a mistyped id gets.
   */
  private async assertReferencesHere(
    definition: MetaobjectDefinition,
    values: MetaobjectEntry['values'],
    held: MetaobjectEntry['values'],
    reader: FieldReader,
  ): Promise<void> {
    const look: ReferenceLookups = {
      entries: async (ids) =>
        (await this.entries.withIds(ids)).map(({ id, definitionId }) => ({ id, contentTypeId: definitionId })),
      file: this.pointed.file ?? (async (id) => ((await this.fileHere(id)) ? { mimeType: '' } : null)),
      records: this.pointed.records,
    };
    for (const field of definition.fields) {
      const added = addedReferences(referencesIn(field.type, held[field.key]), referencesIn(field.type, values[field.key]));
      const problem = await referenceProblem(field, added, look, reader.canSeeFiles !== false);
      if (problem) throw valueRefusal(entryTarget(field), problem.detail, problem.reason, problem.params);
    }
  }

  async deleteEntry(id: string, actor: EntryActor): Promise<void> {
    const { definition, entry } = await this.getEntry(id);
    this.assertMayChange(entry, actor);
    await this.extras.index.removing({ kind: 'entry', typeId: definition.id }, id, () => this.entries.softDelete(id));
    await this.toolkit.emit(CONTENT_EVENTS.entryDeleted, {
      ...entryIdentity(definition, entry),
      wasVisible: this.isLive(entry),
    });
  }
}

/** What an import asks of a save that a form does not. */
interface FromAnImport {
  /** Each value was checked on its own already. */
  readonly checked?: true;
  /** Answers with what would be stored, and stores nothing. */
  readonly checkOnly?: true;
}

const entryValues = (definition: MetaobjectDefinition, { values, checked }: FromAnImport & { readonly values: Record<string, unknown> }) =>
  checked ? completeEntryValues(definition, values) : checkedEntryValues(definition, values);

/** The part of a search listing an entry's own save carries. */
type TypedListing = { readonly title?: string | null; readonly description?: string | null };

interface TypedEntry {
  readonly values?: Readonly<Record<string, unknown>>;
  readonly templateSuffix?: string | null;
  readonly seo?: TypedListing;
}

/** Everything an entry points at, for a form to name. */
export const entryReferences = (definition: MetaobjectDefinition, values: MetaobjectEntry['values']) =>
  definition.fields.flatMap((field) => referencesIn(field.type, values[field.key]));

/** Changing what readers see is `content.publish`, wherever it is done from. */
function assertMayMove(before: MetaobjectEntry, after: MetaobjectEntry, actor: EntryActor): void {
  if (!mayPublish(actor) && movesVisibility(before, after)) throw publishNotAllowed();
}

/** A type that already has more fields than the limit may keep them, and gains none. */
function assertFieldCount(fields: readonly MetaobjectFieldDefinition[], before: number): void {
  if (fields.length > CONTENT_TYPE_LIMITS.fields && fields.length > before) {
    throw new ContentInvariantError('fields', 'has more fields than a type can', 'content.error.fieldLimit', { max: CONTENT_TYPE_LIMITS.fields });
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

    if (!replacement) continue;
    // Another kind is allowed where every stored value fits it; see `retype`.
    if (field.contentTypeId && holdsEntries(replacement.type) && replacement.contentTypeId !== field.contentTypeId) {
      throw new ContentInvariantError(
        'fields',
        `"${field.name}" cannot change type while ${records} still use this type`,
        'content.error.fieldTypeInUse',
        { field: field.name, count: entryCount },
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
        'content.error.fieldRequiredLate',
        { field: field.name, count: entryCount },
      );
    }
  }
}

function changeOf(field: string, from: unknown, to: unknown) {
  return from === to ? null : { field, from, to };
}
export * from './content-type-ports';
export * from './entry-live';
export * from './entry-versions';
export * from './entry-page-service';
export * from './entry-import-ports';
export * from './entry-import-service';
export * from './bulk-edit';
export * from './menu-blog-service';
export * from './blog-post-service';
export * from './custom-field-service';
export * from './custom-field-values';
export * from './shop-fields';
export * from './field-references';
