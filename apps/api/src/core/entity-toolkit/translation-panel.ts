/**
 * Core · entity-toolkit/translation-panel.ts
 * Reading and writing one record's other languages — for any entity.
 *
 * **B53-005.** Batch 51 built this for products, inside `ProductService`: which
 * languages a store publishes in, which fields an entity declares translatable,
 * what a blank means, and when a translation goes stale. Collections, pages and
 * blog posts declare translatable fields too and had none of it, so a French
 * collection showed French product cards under an English title.
 *
 * The same move the SEO capability made one batch after IT was written for one
 * entity (**B42-001** / `seo.ts`, `seo-routes.ts`): the rules go to Core, the
 * module keeps what genuinely differs — which table, which fields, and what the
 * source text is. Four copies of "a blank clears rather than storing an empty
 * string" is four chances to write the forgiving version, and the forgiving
 * version publishes a blank title to every customer reading in that language.
 *
 * Every refusal here carries a `reason` and its `params` (§4.9.4 / §9.24), so
 * an admin renders `t(reason, params)` in the merchant's own language rather
 * than the English sentence this file happens to spell.
 * Layer: core.
 */

import { createHash } from 'node:crypto';

/** One field of one record in one language, as stored. */
export interface StoredTranslation {
  readonly value: string;
  /** The source changed after this was written — core's `markOutdated` rule. */
  readonly outdated: boolean;
  /** Which writing of it this is. New with every save, whatever the words. */
  readonly version?: string;
}

/**
 * What a save or a clear was decided on: the version read, or null for "there
 * was none". Left out, whatever is there is replaced.
 */
export type TranslationSeen = string | null;

/**
 * Where a record's other languages live.
 *
 * The same shape `SeoPort` has and for the same reason: a service should know
 * the rules and not the dialect. `SqlTranslationRepository` satisfies it for
 * any entity's satellite table.
 */
export interface TranslationPort {
  forOwner(ownerId: string, locale: string): Promise<Record<string, StoredTranslation>>;
  /** False when what was seen is not there any more; nothing is written then. */
  save(ownerId: string, locale: string, field: string, value: string, seen?: TranslationSeen): Promise<boolean | void>;
  clear(ownerId: string, locale: string, field: string, seen?: TranslationSeen): Promise<boolean | void>;
  /** All of `work` is kept, or none of it. A port without it keeps each write as it comes. */
  together?<T>(work: (port: TranslationPort) => Promise<T>): Promise<T>;
  markOutdated(ownerId: string, fields: readonly string[]): Promise<void>;
}

/**
 * Which languages this store publishes in, default first.
 *
 * A port rather than a read: `stores` belongs to auth and no module may read
 * another's tables (§14.1). The composition root supplies it.
 */
export type StoreLocalesPort = () => Promise<readonly string[]>;

export interface TranslationEntry {
  readonly field: string;
  /** What the record says in the store's own language. */
  readonly source: string;
  readonly value: string;
  readonly outdated: boolean;
  /** Which text this was. Sent back with a change, so nobody writes over another's. */
  readonly revision: string;
}

/** By field, the revision somebody was looking at. A field without one is not checked. */
export type TranslationRevisions = Readonly<Record<string, string>>;

export interface EntityTranslations {
  /** Every language the store publishes in, the default first. */
  readonly locales: readonly string[];
  /** The ones a record can be translated INTO — the default excluded. */
  readonly translatable: readonly string[];
  /** The one these entries are for, or null when the store publishes in one. */
  readonly locale: string | null;
  readonly entries: readonly TranslationEntry[];
}

/** What a caller supplies once per entity. */
export interface TranslationSubject {
  readonly port?: TranslationPort;
  readonly storeLocales?: StoreLocalesPort;
  /** The entity's declared translatable fields, in the order a screen shows them. */
  readonly fields: readonly string[];
  /** What the record itself says, per field, in the store's own language. */
  source(field: string): string;
  /** Named in the refusal when the store cannot store translations at all. */
  readonly entity: string;
}

/** Refusals this file can produce, as catalogue keys (§4.9.4). */
export type TranslationRefusal =
  | 'translation.locale.notPublished'
  | 'translation.locale.isSource'
  | 'translation.field.notTranslatable'
  | 'error.tooLong';

export type RefusalParams = Readonly<Record<string, string | number>>;

/**
 * A refusal a merchant reads, in their own language.
 *
 * The English `detail` stays for logs and for a client that has no catalogue;
 * `reason` and `params` are what an admin renders. Both, rather than either —
 * a code with no sentence is unreadable in a log, and a sentence with no code
 * cannot be translated.
 */
function refuse(
  reason: TranslationRefusal,
  detail: string,
  params: RefusalParams,
  pointer: string,
): Error {
  return Object.assign(new Error(detail), {
    status: 422,
    code: 'validation_failed',
    reason,
    params,
    pointer,
  });
}

const stale = (field: string, locale: string): Error =>
  Object.assign(new Error(`Somebody else changed "${field}" in "${locale}".`), {
    status: 409,
    code: 'conflict',
    reason: 'translation.stale',
    pointer: field,
  });

const revisionOf = (value: string | undefined): string =>
  createHash('sha256').update(value ?? '').digest('base64url').slice(0, 16);

/** The originals are held to one line of the database, and what replaces them is too. */
const ONE_LINE_MAX = 255;
const isOneLine = (field: string): boolean =>
  ['title', 'handle', 'name', 'listTitle'].includes(field) || field.startsWith('item:') || field.startsWith('fields.');

/**
 * The languages a record can be translated into.
 *
 * The store's default is excluded on purpose: the source text IS the default
 * language, so offering it would be a form for translating English into
 * English — a control that looks like a feature and does nothing.
 */
async function languagesOf(
  subject: TranslationSubject,
): Promise<{ locales: readonly string[]; translatable: readonly string[] }> {
  const locales = subject.storeLocales ? await subject.storeLocales() : [];
  return { locales, translatable: locales.slice(1) };
}

/**
 * One rule, two reasons a locale can fail it.
 *
 * Telling a merchant the wrong one is worse than saying nothing: "this store
 * does not publish in en-US" is FALSE for a store whose default language is
 * English — it publishes in English, and English is simply not something an
 * English record is translated into. (**B52-001** found that by reading the
 * response.)
 */
function notATarget(locale: string, locales: readonly string[]): Error {
  return locales.includes(locale)
    ? refuse(
        'translation.locale.isSource',
        `"${locale}" is the language this record is already written in.`,
        { locale },
        'locale',
      )
    : refuse(
        'translation.locale.notPublished',
        `This store does not publish in "${locale}". Add it in Settings first.`,
        { locale },
        'locale',
      );
}

/**
 * What a record says in one of the store's other languages.
 *
 * A store publishing in one language gets `locale: null` and no entries — not
 * an error and not an empty form: there is nothing to translate into until the
 * merchant adds a language, and the screen says so.
 *
 * The CALLER proves ownership before calling this. Every satellite table is
 * keyed by a guessable owner id, so "load the record first" is the only guard
 * there is — the same rule `seoFor` follows.
 */
export async function readTranslations(
  subject: TranslationSubject,
  ownerId: string,
  locale?: string | null,
): Promise<EntityTranslations> {
  const { locales, translatable } = await languagesOf(subject);

  const wanted = (locale ?? '').trim();
  if (wanted !== '' && !translatable.includes(wanted)) throw notATarget(wanted, locales);

  const active = wanted !== '' ? wanted : (translatable[0] ?? null);
  if (active === null) return { locales, translatable, locale: null, entries: [] };

  const stored = subject.port ? await subject.port.forOwner(ownerId, active) : {};

  return {
    locales,
    translatable,
    locale: active,
    entries: subject.fields.map((field) => ({
      field,
      source: subject.source(field),
      value: stored[field]?.value ?? '',
      outdated: stored[field]?.outdated ?? false,
      revision: revisionOf(stored[field]?.value),
    })),
  };
}

/**
 * Stores a record's text in one language.
 *
 * Two refusals, and both are the platform refusing to store something nothing
 * could read back: a locale the store does not publish in would sit under a
 * language switcher that never offers it, and a field the entity does not
 * declare translatable has no source to fall back to and no reader that asks.
 *
 * Every field is checked BEFORE any is written (**B52-002**). A payload of
 * `{title, price}` that stored the title and then refused is a 422 the merchant
 * reads as "nothing happened" over a record that has in fact changed.
 *
 * A blank CLEARS rather than storing an empty string. `resolveTranslation`
 * falls back to the source when a field has no record, so a stored `''` is not
 * "untranslated" — it is a blank title for every customer reading in that
 * language.
 */
export async function writeTranslations(
  subject: TranslationSubject,
  ownerId: string,
  locale: string,
  values: Readonly<Record<string, string>>,
  revisions: TranslationRevisions = {},
): Promise<EntityTranslations> {
  const { locales, translatable } = await languagesOf(subject);
  if (!translatable.includes(locale)) throw notATarget(locale, locales);

  const port = subject.port;
  if (!port) {
    /**
     * The B42-002 rule, one capability across: a writer that cannot write must
     * refuse rather than answer 200 with the merchant's text and store nothing.
     */
    throw Object.assign(
      new Error(`This store cannot store translations for ${subject.entity}.`),
      { status: 500, code: 'internal_error' },
    );
  }

  for (const field of Object.keys(values)) {
    if (!subject.fields.includes(field)) {
      throw refuse(
        'translation.field.notTranslatable',
        `"${field}" is not a field this record can be translated in.`,
        { field },
        field,
      );
    }
    if (isOneLine(field) && values[field]!.trim().length > ONE_LINE_MAX) {
      throw refuse('error.tooLong', `"${field}" is too long.`, { max: ONE_LINE_MAX }, field);
    }
  }

  const stored = Object.keys(revisions).length > 0 ? await port.forOwner(ownerId, locale) : {};
  const writes: { readonly field: string; readonly raw: string; readonly seen?: TranslationSeen; readonly typed: boolean }[] = [];
  // In one order always, or two saves could each wait for the other.
  for (const field of Object.keys(values).sort()) {
    const raw = values[field]!;
    const read = revisions[field];
    if (read === undefined) {
      writes.push({ field, raw, typed: true });
      continue;
    }
    const now = stored[field]?.value ?? '';
    // Sent back as it was read: somebody else's change to it stands.
    const typed = read !== revisionOf(raw);
    if (now !== raw) {
      if (!typed) continue;
      if (read !== revisionOf(now)) throw stale(field, locale);
    } else if (!stored[field]?.outdated) continue;
    writes.push({ field, raw, typed, seen: stored[field] ? stored[field].version : null });
  }

  /**
   * The check above is asked again by each write itself. Two people who save at
   * once have both read the same text, so both pass it, and one would be lost.
   */
  const together: NonNullable<TranslationPort['together']> = port.together?.bind(port) ?? ((work) => work(port));
  if (writes.length > 0) {
    await together(async (held) => {
      for (const { field, raw, seen, typed } of writes) {
        const kept = raw.trim() === ''
          ? await held.clear(ownerId, locale, field, seen)
          : await held.save(ownerId, locale, field, raw, seen);
        if (kept === false && typed) throw stale(field, locale);
      }
    });
  }

  return readTranslations(subject, ownerId, locale);
}

/**
 * Flags every language's copy of the fields a save has just changed.
 *
 * Called from an entity's own write path, because that is the only place that
 * knows a title moved. Driven off the DIFF rather than the input: a PATCH that
 * sends the same title back has changed nothing, and flagging every French
 * field on a price edit teaches merchants to ignore the badge.
 */
export async function markTranslationsOutdated(
  subject: Pick<TranslationSubject, 'port' | 'fields'>,
  ownerId: string,
  changedFields: readonly string[],
): Promise<void> {
  const touched = changedFields.filter((field) => subject.fields.includes(field));
  if (touched.length === 0 || !subject.port) return;
  await subject.port.markOutdated(ownerId, touched);
}
