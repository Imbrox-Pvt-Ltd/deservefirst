/**
 * Catalog · application/product-service.ts
 * Use-cases for the Product aggregate. Takes typed input, returns typed DTOs,
 * and knows nothing about HTTP, GraphQL or the queue — so REST, GraphQL and the
 * worker all call the same code and cannot diverge (§13.1).
 * Layer: application.
 */

import {
  type Connection,
  type ListQuery,
  type Money,
  type StoreId,
} from '@deservefirst/contracts';

import { productResource } from '../contracts';
import {
  describeChange,
  diffFields,
  readSeo,
  writeSeo,
  type SeoFields,
  type SeoPort,
  type ToolkitPorts,
} from '../../../core/entity-toolkit';

export type { ToolkitPorts };
import {
  assertProductValid,
  assertTransitionAllowed,
  canPublish,
  type Product,
  buildVariantMatrix,
  ProductInvariantError,
  type ProductOption,
  type ProductStatus,
  type ProductVariant,
} from '../domain';
import { CATALOG_EVENTS } from '../events';

/**
 * Ports this use-case needs. Declared here and implemented in infrastructure —
 * the dependency points inward, which is what keeps the domain testable.
 */
export interface ProductRepository {
  findById(id: string): Promise<Product | null>;
  findByHandle(handle: string): Promise<Product | null>;
  /**
   * Who owns an address, deleted products included (**B44-005**).
   *
   * Optional so every existing construction and every test double keeps
   * working; absent means the caller falls back to the live-only question,
   * which is what it asked before this existed.
   */
  ownerOfHandle?(handle: string): Promise<{ id: string; title: string; deleted: boolean } | null>;
  /** Replaces a product's tags (**B44-001**). Optional so test doubles need not. */
  setTags?(productId: string, tags: readonly string[]): Promise<void>;
  /** Custom fields: the store's definitions, this product's values (**B49-003**). */
  metafields?: ProductMetafieldPort;
  /** This product's fields in the store's other languages (**B51-004**). */
  translations?: ProductTranslationPort;
  takenHandles(prefix: string): Promise<ReadonlySet<string>>;
  list(query: ListQuery): Promise<Connection<Product>>;
  insert(product: Product): Promise<Product>;
  update(product: Product, expectedVersion: number): Promise<Product>;
  replaceVariants(productId: string, variants: readonly ProductVariant[]): Promise<void>;
  softDelete(id: string): Promise<void>;
}

/** A definition as the product screen and the save path need it (**B49-003**). */
export interface ProductMetafieldDefinition {
  readonly id: string;
  readonly namespace: string;
  readonly key: string;
  readonly valueType: string;
  readonly name?: string;
  readonly description?: string | null;
}

/**
 * Where a product's custom fields live.
 *
 * `save` takes the RAW cell and does the conversion and validation itself, so
 * the screen and the import cannot drift apart about what `12.50` means for a
 * `number_decimal` — one implementation, two callers.
 */
export interface ProductMetafieldPort {
  definitions(): Promise<readonly ProductMetafieldDefinition[]>;
  valuesOf(productId: string): Promise<Record<string, string>>;
  save(productId: string, definition: ProductMetafieldDefinition, raw: string): Promise<void>;
  clear(productId: string, namespace: string, key: string): Promise<void>;
}

/**
 * Where a product's other languages live (**B51-004**).
 *
 * A port for the reason the metafield one is: the table is the product's
 * storage, and the service should not know which dialect it is written in. What
 * it does know — which fields may be translated, which languages the store
 * publishes in, and that editing a source invalidates its translations — is
 * here, because those are rules rather than storage.
 */
export interface ProductTranslationPort {
  forProduct(
    productId: string,
    locale: string,
  ): Promise<Record<string, { value: string; outdated: boolean }>>;
  save(productId: string, locale: string, field: string, value: string): Promise<void>;
  clear(productId: string, locale: string, field: string): Promise<void>;
  markOutdated(productId: string, fields: readonly string[]): Promise<void>;
}

/**
 * Which languages this store publishes in (**B51-004**).
 *
 * A port rather than a read, because the answer lives on the `stores` row and
 * this module may not read another module's tables (§14.1) — the same shape the
 * history reader uses to turn an actor id into a person's name. The store's
 * default locale comes back first, which is what makes "every language except
 * the one the product is already written in" expressible without this module
 * learning what a default locale is.
 */
export type StoreLocalesPort = () => Promise<readonly string[]>;

/** One field of one product in one language, as the panel renders it. */
export interface ProductTranslationEntry {
  readonly field: string;
  /** What the product says in the store's own language. */
  readonly source: string;
  readonly value: string;
  readonly outdated: boolean;
}

export interface ProductTranslations {
  /** Every language the store publishes in, the default first. */
  readonly locales: readonly string[];
  /** The languages a product can be translated INTO — the default excluded. */
  readonly translatable: readonly string[];
  /** The one these entries are for, or null when the store publishes in one language. */
  readonly locale: string | null;
  readonly entries: readonly ProductTranslationEntry[];
}

/**
 * The fields a Product may be translated in, taken from the resource that
 * already says so rather than listed a second time here.
 *
 * The manifest's `translatableFields` and this must agree — `products_translations`
 * is provisioned from the manifest, and a field this accepted but the manifest
 * did not declare would be stored in a table whose existence depends on the
 * other list. A test asserts they match rather than a comment asking nicely.
 */
export const PRODUCT_TRANSLATABLE_FIELDS: readonly string[] = productResource.fields
  .filter((field) => field.translatable)
  .map((field) => field.name);

export interface CreateProductInput {
  readonly title: string;
  readonly description?: string;
  readonly handle?: string;
  readonly vendor?: string | null;
  readonly productType?: string | null;
  readonly price: Money;
  readonly compareAtPrice?: Money | null;
  readonly costPerItem?: Money | null;
  readonly status?: ProductStatus;
}

export interface UpdateProductInput extends Partial<CreateProductInput> {
  readonly id: string;
  /** Optimistic concurrency — a stale write loses rather than clobbering. */
  readonly expectedVersion: number;
}

/**
 * What a product says in the store's own language, for one translatable field.
 *
 * Read off the aggregate rather than passed in, so the panel's source column
 * and the product's actual text cannot drift — the old panel's literal
 * "Source description" is what drifting all the way looks like. A field that is
 * declared translatable but holds no text answers with an empty string: the
 * merchant has nothing to translate yet, which is different from an error.
 */
function sourceValueOf(product: Product, field: string): string {
  const value = (product as unknown as Record<string, unknown>)[field];
  return typeof value === 'string' ? value : '';
}

export class ProductNotFoundError extends Error {
  readonly status = 404;
  constructor(readonly id: string) {
    super(`No product with id "${id}" in this store.`);
    this.name = 'ProductNotFoundError';
  }
}

export class ProductService {
  constructor(
    private readonly repository: ProductRepository,
    private readonly toolkit: ToolkitPorts,
    private readonly storeId: StoreId,
    /**
     * Where this product's search listing lives (**B41-005**).
     *
     * Optional for the reason the content module's is: a store without the
     * satellite table wired simply has no overrides, and every read falls back
     * to what the product itself says. It is NOT optional in the composition
     * root — see there.
     */
    private readonly seo?: SeoPort,
    /**
     * Which languages this store publishes in (**B51-004**).
     *
     * Optional like the SEO port and for the same reason: a construction that
     * does not supply it — a test double, the storefront's read-only use —
     * behaves as a store with one language, which is what every store on this
     * platform was until this batch. It is NOT optional in the composition
     * root, because a merchant who added French must be offered French.
     */
    private readonly storeLocales?: StoreLocalesPort,
  ) {}

  /**
   * The store's languages, default first, and the ones a product can be
   * translated into (**B51-004**).
   *
   * The default is excluded from the second list on purpose: the source text IS
   * the default language, so offering it as a target would be a form for
   * translating English into English — which is exactly the sort of control
   * that looks like a feature and does nothing.
   */
  private async languages(): Promise<{ locales: readonly string[]; translatable: readonly string[] }> {
    const locales = this.storeLocales ? await this.storeLocales() : [];
    return { locales, translatable: locales.slice(1) };
  }

  /**
   * The search listing a merchant typed for this product.
   *
   * `get` first, so a product in another store 404s before its SEO row is
   * read — the satellite table is keyed by owner id, and an id is guessable.
   */
  async seoFor(id: string): Promise<SeoFields> {
    await this.get(id);
    return readSeo(this.seo, id);
  }

  /**
   * Saves the search listing.
   *
   * Separate from `update` for the same reason it is separate for pages: these
   * are the fields a merchant tunes for search, and saving the product's title
   * or price must not quietly rewrite a meta description somebody worked on.
   *
   * **B41-005 is what this closes.** The panel has been on the product screen
   * since it was written — with a live preview built from core's own rules —
   * and had nowhere to save to. A merchant typed, watched the preview update,
   * pressed save, and lost it.
   */
  async saveSeo(id: string, fields: SeoFields): Promise<SeoFields> {
    await this.get(id);
    /**
     * Validation and the refusal both live in core (**B42-002**).
     *
     * They were written here first, inline, and the first version returned the
     * fields whether or not there was anywhere to put them — 200 with the
     * merchant's text and an empty table. Collections and blog posts now need
     * the same rule, and four copies of it is four chances to write the
     * forgiving version again.
     */
    return writeSeo(this.seo, id, fields, 'products');
  }

  async list(query: ListQuery): Promise<Connection<Product>> {
    return this.repository.list(query);
  }

  async get(id: string): Promise<Product> {
    const product = await this.repository.findById(id);
    if (!product) throw new ProductNotFoundError(id);
    return product;
  }

  /**
   * The product living at an address, or null.
   *
   * Added for the catalogue import (**B17-009**), which has to know whether a
   * row would land on top of a product that is already there. `create` alone
   * cannot answer it: its job is to make a handle unique, so it disambiguates
   * to `linen-shirt-2` and succeeds, and a merchant re-running a corrected file
   * gets a second copy of everything they already imported.
   */
  async byHandle(handle: string): Promise<Product | null> {
    return this.repository.findByHandle(handle);
  }

  /**
   * Whether an address is spoken for, and by what (**B44-005**).
   *
   * A different question from `byHandle`, and the difference is the defect it
   * closes. `byHandle` answers "what is live here" — right for a screen, wrong
   * for "may I create at this address", because `create` treats a soft-deleted
   * handle as taken (so a restored product keeps its own address) and quietly
   * disambiguates to `-2`. The import asked the live question, got null, and
   * minted a ghost.
   */
  /**
   * Replaces a product's tags (**B44-001**).
   *
   * On the service rather than reached for directly, so the import goes through
   * the same door every other caller will — and so a store whose repository
   * cannot write tags says so instead of quietly dropping them. Absent is a
   * refusal for the same reason `saveSeo` refuses (**B42-002**): a writer that
   * cannot write must not report success.
   */
  /**
   * The store's Product metafield definitions, and this product's values.
   *
   * **B49-003.** The product screen has shown a Metafields panel since it was
   * written — with two hardcoded fields, `taxonomy.color` and `taxonomy.fabric`,
   * invented choice lists, and `onChange: () => {}`. They were not the store's
   * definitions and they saved nowhere: B41-005's dead control, on the screen
   * whose data Batch 49's import made real.
   *
   * `get` first, so a product in another store 404s before its satellite table
   * is touched — the same order every other satellite reader uses, and for the
   * same reason: the table is keyed by owner id and an id is guessable.
   */
  async metafieldsFor(id: string): Promise<{
    definitions: readonly ProductMetafieldDefinition[];
    values: Readonly<Record<string, string>>;
  }> {
    await this.get(id);
    if (!this.repository.metafields) return { definitions: [], values: {} };

    const [definitions, values] = await Promise.all([
      this.repository.metafields.definitions(),
      this.repository.metafields.valuesOf(id),
    ]);
    return { definitions, values };
  }

  /**
   * Saves this product's custom fields.
   *
   * Only definitions the store actually has: a value posted for a key with no
   * definition is refused rather than stored, which is the same rule the import
   * follows (**B44-001**) and for the same reason — a metafield without a
   * definition has no type, no validation and nothing to render it.
   *
   * A blank clears rather than storing an empty string. The storefront's reader
   * would hand a theme `''` and the theme would print an empty label, so
   * "cleared" and "empty" have to be different things in the table.
   */
  async saveMetafields(id: string, values: Readonly<Record<string, string>>): Promise<void> {
    await this.get(id);

    const port = this.repository.metafields;
    if (!port) {
      throw Object.assign(new Error('This store cannot store custom fields for products.'), {
        status: 500,
        code: 'internal_error',
      });
    }

    const definitions = await port.definitions();

    for (const [name, raw] of Object.entries(values)) {
      const definition = definitions.find((entry) => `${entry.namespace}.${entry.key}` === name);
      if (!definition) {
        throw Object.assign(new Error(`This store has no custom field called "${name}".`), {
          status: 422,
          code: 'validation_failed',
          pointer: name,
        });
      }

      if (raw.trim() === '') {
        await port.clear(id, definition.namespace, definition.key);
        continue;
      }

      await port.save(id, definition, raw);
    }
  }

  /**
   * This product in one of the store's other languages (**B51-004**).
   *
   * The panel showed two hardcoded locales — `fr-CA` and `hi`, nobody's — an
   * entry whose source read "Source description", an invented "Needs review"
   * badge and `onChange: () => {}`. What is answered here is the store's own
   * languages, this product's own source text, and whatever has actually been
   * stored for the language asked for.
   *
   * A store publishing in one language gets `locale: null` and no entries. That
   * is not an error and not an empty form: there is nothing to translate into
   * until the merchant adds a language, and the screen says so.
   *
   * `get` first, so a product in another store 404s before its satellite is
   * read — the same order every other satellite reader uses.
   */
  async translationsFor(id: string, locale?: string | null): Promise<ProductTranslations> {
    const product = await this.get(id);
    const { locales, translatable } = await this.languages();

    const wanted = (locale ?? '').trim();
    if (wanted !== '' && !translatable.includes(wanted)) {
      throw this.notATarget(wanted, locales);
    }

    const active = wanted !== '' ? wanted : (translatable[0] ?? null);
    if (active === null) return { locales, translatable, locale: null, entries: [] };

    const stored = this.repository.translations
      ? await this.repository.translations.forProduct(id, active)
      : {};

    return {
      locales,
      translatable,
      locale: active,
      entries: PRODUCT_TRANSLATABLE_FIELDS.map((field) => ({
        field,
        source: sourceValueOf(product, field),
        value: stored[field]?.value ?? '',
        outdated: stored[field]?.outdated ?? false,
      })),
    };
  }

  /**
   * Saves this product's text in one language (**B51-004**).
   *
   * Two refusals, and both are the platform refusing to store something nothing
   * could ever read back. A locale the store does not publish in would sit in
   * the table below a language switcher that never offers it; a field the
   * entity does not declare translatable has no source to fall back to and no
   * reader that asks for it.
   *
   * A blank clears rather than storing an empty string, for the reason the
   * metafields panel does (**B50-002**) — with one more consequence here.
   * Core's `resolveTranslation` falls back to the source when a field has no
   * record, so a stored `''` is not "untranslated": it is a product whose title
   * is blank for every customer reading in that language.
   */
  async saveTranslations(
    id: string,
    locale: string,
    values: Readonly<Record<string, string>>,
  ): Promise<ProductTranslations> {
    await this.get(id);

    const { locales, translatable } = await this.languages();
    if (!translatable.includes(locale)) throw this.notATarget(locale, locales);

    const port = this.repository.translations;
    if (!port) {
      throw Object.assign(new Error('This store cannot store translations for products.'), {
        status: 500,
        code: 'internal_error',
      });
    }

    /**
     * Every field checked before any of them is written.
     *
     * The first version validated inside the write loop, so a payload of
     * `{title, price}` stored the title and then refused — a 422 the merchant
     * reads as "nothing happened" over a product that had in fact changed.
     * Found by falsifying: disabling the locale guard left every test green
     * because the read at the end of this method refuses the same locale a
     * second time, so the rejection the tests asserted arrived AFTER the rows
     * had been written. The tests now assert that nothing was written; this
     * makes that true for the field guard as well.
     */
    for (const field of Object.keys(values)) {
      if (!PRODUCT_TRANSLATABLE_FIELDS.includes(field)) {
        throw Object.assign(new Error(`"${field}" is not a field a product can be translated in.`), {
          status: 422,
          code: 'validation_failed',
          pointer: field,
        });
      }
    }

    for (const [field, raw] of Object.entries(values)) {
      if (raw.trim() === '') {
        await port.clear(id, locale, field);
        continue;
      }

      await port.save(id, locale, field, raw);
    }

    return this.translationsFor(id, locale);
  }

  /**
   * The refusal both paths share — in the two wordings it actually has.
   *
   * One rule, two reasons a locale can fail it, and telling a merchant the
   * wrong one is worse than saying nothing. "This store does not publish in
   * en-US" is FALSE for a store whose default language is English: it publishes
   * in English, and English is simply not something a product written in
   * English is translated into. The first version of this said exactly that to
   * anyone who posted the default, and it was found by reading the response
   * rather than by any test.
   */
  private notATarget(locale: string, locales: readonly string[]) {
    const message = locales.includes(locale)
      ? `"${locale}" is the language this product is already written in.`
      : `This store does not publish in "${locale}". Add it in Settings first.`;

    return Object.assign(new Error(message), {
      status: 422,
      code: 'validation_failed',
      pointer: 'locale',
    });
  }

  /**
   * A note a person leaves on a product (**B51-001**).
   *
   * The timeline panel has had a comment box since it was written and its Post
   * button called `() => {}` — a merchant could type a note, press it, and
   * watch the box empty with nothing kept. It goes through `recordTimeline`
   * like every other entry, so a comment and a change live in one history
   * rather than two lists a screen has to interleave.
   *
   * `get` first, so a note cannot be attached to another store's product.
   */
  async comment(id: string, message: string): Promise<void> {
    const product = await this.get(id);

    const text = message.trim();
    if (text === '') {
      throw new ProductInvariantError('message', 'a comment needs something in it');
    }
    if (text.length > 2000) {
      throw new ProductInvariantError('message', 'a comment must be shorter than 2000 characters');
    }

    await this.toolkit.recordTimeline({
      ownerId: product.id,
      message: text,
      changes: [],
      // Not `system`: this is a person speaking, and the screen says so.
      kind: 'comment',
    });
  }

  async setTags(id: string, tags: readonly string[]): Promise<void> {
    await this.get(id);
    if (!this.repository.setTags) {
      throw Object.assign(new Error('This store cannot store tags for products.'), {
        status: 500,
        code: 'internal_error',
      });
    }
    await this.repository.setTags(id, tags);
  }

  async handleOwner(handle: string): Promise<{ id: string; title: string; deleted: boolean } | null> {
    if (this.repository.ownerOfHandle) return this.repository.ownerOfHandle(handle);

    const live = await this.repository.findByHandle(handle);
    return live ? { id: live.id, title: live.title, deleted: false } : null;
  }

  async create(input: CreateProductInput): Promise<Product> {
    const base = this.toolkit.slugify(input.handle ?? input.title);
    const taken = await this.repository.takenHandles(base);

    const product: Product = {
      id: this.toolkit.newId(),
      handle: this.toolkit.disambiguate(base, taken),
      title: input.title,
      description: input.description ?? '',
      status: input.status ?? 'draft',
      vendor: input.vendor ?? null,
      productType: input.productType ?? null,
      price: input.price,
      compareAtPrice: input.compareAtPrice ?? null,
      costPerItem: input.costPerItem ?? null,
      variants: [],
      optionNames: [],
      publishedChannels: [],
      version: 1,
    };

    assertProductValid(product);
    const saved = await this.repository.insert(product);

    await this.toolkit.recordTimeline({
      ownerId: saved.id,
      message: 'created this product',
      changes: [],
    });
    await this.toolkit.emit(CATALOG_EVENTS.productCreated, {
      productId: saved.id,
      handle: saved.handle,
      title: saved.title,
    });

    return saved;
  }

  /**
   * Replaces a product's option sets, regenerating the variant matrix.
   *
   * Prices and SKUs already entered are carried across by option combination,
   * so adding a colour does not blank the sizes someone spent an afternoon
   * pricing. Combinations that no longer exist are dropped — that is what
   * removing an option value means — and the screen warns before saving.
   */
  async setOptions(
    id: string,
    expectedVersion: number,
    options: readonly ProductOption[],
  ): Promise<Product> {
    const existing = await this.get(id);

    const variants = buildVariantMatrix(options, existing.variants, {
      price: existing.price,
      newId: () => this.toolkit.newId(),
    });

    const next: Product = {
      ...existing,
      optionNames: options
        .filter((option) => option.name.trim() !== '' && option.values.length > 0)
        .map((option) => option.name),
      variants,
      version: existing.version + 1,
    };

    assertProductValid(next);
    const saved = await this.repository.update(next, expectedVersion);
    await this.repository.replaceVariants(saved.id, variants);

    await this.toolkit.recordTimeline({
      ownerId: saved.id,
      message:
        variants.length === 0
          ? `options removed from "${saved.title}"`
          : `options changed on "${saved.title}" — ${variants.length} variants`,
      changes: [{ field: 'optionNames', from: existing.optionNames, to: next.optionNames }],
    });

    return { ...saved, variants };
  }

  /**
   * Per-variant price, SKU and stock. The matrix itself is not editable here:
   * which combinations exist follows from the options, and letting this endpoint
   * add one would let the two disagree.
   */
  async updateVariants(
    id: string,
    expectedVersion: number,
    patches: readonly { id: string; sku?: string | null; price?: Money; inventoryQuantity?: number }[],
  ): Promise<Product> {
    const existing = await this.get(id);
    const byId = new Map(patches.map((patch) => [patch.id, patch]));

    for (const patchId of byId.keys()) {
      if (!existing.variants.some((variant) => variant.id === patchId)) {
        throw new ProductInvariantError('variants', `no variant "${patchId}" on this product`);
      }
    }

    const variants: ProductVariant[] = existing.variants.map((variant) => {
      const patch = byId.get(variant.id);
      if (!patch) return variant;
      return {
        ...variant,
        sku: patch.sku === undefined ? variant.sku : patch.sku,
        price: patch.price ?? variant.price,
        inventoryQuantity:
          patch.inventoryQuantity === undefined ? variant.inventoryQuantity : patch.inventoryQuantity,
      };
    });

    const next: Product = { ...existing, variants, version: existing.version + 1 };

    // Validated before anything is written: a variant priced in another currency
    // must not land in the table and then fail the product's own check.
    assertProductValid(next);
    const saved = await this.repository.update(next, expectedVersion);
    await this.repository.replaceVariants(saved.id, variants);

    return { ...saved, variants };
  }

  async update(input: UpdateProductInput): Promise<Product> {
    const existing = await this.get(input.id);

    if (input.status && input.status !== existing.status) {
      assertTransitionAllowed(existing.status, input.status);
    }

    /**
     * A handle change is a URL change, and the 301 is recorded from the event
     * below — `previousHandle` is carried for exactly that.
     *
     * That sentence was here before anything was listening, so renaming a
     * product broke every link to it while the code said otherwise. The
     * subscriber lives in the composition root, where the storefront (which
     * owns the redirect table) can hear this module without this module
     * learning that anybody cares.
     */
    let handle = existing.handle;
    if (input.handle && input.handle !== existing.handle) {
      const base = this.toolkit.slugify(input.handle);
      handle = this.toolkit.disambiguate(base, await this.repository.takenHandles(base));
    }

    const next: Product = {
      ...existing,
      handle,
      title: input.title ?? existing.title,
      description: input.description ?? existing.description,
      status: input.status ?? existing.status,
      vendor: input.vendor === undefined ? existing.vendor : input.vendor,
      productType: input.productType === undefined ? existing.productType : input.productType,
      price: input.price ?? existing.price,
      compareAtPrice: input.compareAtPrice === undefined ? existing.compareAtPrice : input.compareAtPrice,
      costPerItem: input.costPerItem === undefined ? existing.costPerItem : input.costPerItem,
      version: existing.version + 1,
    };

    assertProductValid(next);
    const saved = await this.repository.update(next, input.expectedVersion);

    // The timeline is only worth having if it records what actually changed.
    // Diffing here rather than in the repository keeps the record in terms the
    // merchant recognises — domain fields, not column names.
    const changes = diffFields(
      existing as unknown as Record<string, unknown>,
      next as unknown as Record<string, unknown>,
      ['title', 'handle', 'description', 'status', 'vendor', 'productType'],
    );
    if (changes.length > 0) {
      await this.toolkit.recordTimeline({
        ownerId: saved.id,
        message: changes.length === 1 ? describeChange(changes[0]!) : `made ${changes.length} changes`,
        changes,
      });
    }

    /**
     * A translation is only as current as its source (**B51-004**).
     *
     * Core has carried this rule since the toolkit was written — `markOutdated`
     * — as a pure function over records nothing ever loaded, which is why the
     * panel's "Needs review" badge was a hardcoded `true`. This is the only
     * place that knows a title moved, so it is the place that says so.
     *
     * Driven off the diff rather than off the input: a PATCH that sends the
     * same title back has changed nothing, and flagging every French field on a
     * price edit would teach merchants to ignore the badge.
     */
    const translatedFieldsTouched = changes
      .map((change) => change.field)
      .filter((field) => PRODUCT_TRANSLATABLE_FIELDS.includes(field));
    if (translatedFieldsTouched.length > 0 && this.repository.translations) {
      await this.repository.translations.markOutdated(saved.id, translatedFieldsTouched);
    }

    await this.toolkit.emit(CATALOG_EVENTS.productUpdated, {
      productId: saved.id,
      handle: saved.handle,
      previousHandle: existing.handle,
    });

    return saved;
  }

  /** Publishing is a rule-checked transition, not an enum write. */
  async publish(id: string, channels: readonly string[], expectedVersion: number): Promise<Product> {
    const existing = await this.get(id);
    const verdict = canPublish(existing);
    if (!verdict.ok) {
      throw new ProductInvariantError('status', verdict.reason);
    }

    const next: Product = {
      ...existing,
      status: 'active',
      publishedChannels: [...new Set([...existing.publishedChannels, ...channels])],
      version: existing.version + 1,
    };

    const saved = await this.repository.update(next, expectedVersion);
    await this.toolkit.recordTimeline({
      ownerId: saved.id,
      message: `published to ${saved.publishedChannels.join(', ') || 'no channels'}`,
      changes: [],
    });
    await this.toolkit.emit(CATALOG_EVENTS.productPublished, {
      productId: saved.id,
      channels: saved.publishedChannels,
    });
    return saved;
  }

  async archive(id: string, expectedVersion: number): Promise<Product> {
    const existing = await this.get(id);
    assertTransitionAllowed(existing.status, 'archived');

    const saved = await this.repository.update(
      { ...existing, status: 'archived', publishedChannels: [], version: existing.version + 1 },
      expectedVersion,
    );
    await this.toolkit.recordTimeline({
      ownerId: saved.id,
      message: 'archived this product',
      changes: [],
    });
    await this.toolkit.emit(CATALOG_EVENTS.productArchived, { productId: saved.id });
    return saved;
  }

  /** Soft delete: hidden and restorable, never destroyed (§12.1). */
  async delete(id: string): Promise<void> {
    await this.get(id);
    await this.repository.softDelete(id);
  }

  /** Exposed so the API layer can serialise without importing the resource file. */
  get resource() {
    return productResource;
  }

  get scope(): StoreId {
    return this.storeId;
  }
}
