/**
 * Content · application/entry-page-service.ts
 * What an entry and the list of its type say as pages: their search listings,
 * their other languages, and where they are.
 *
 * Beside `MetaobjectService` rather than in it: that one decides what an entry
 * is, and works for types no visitor ever opens a page of.
 * Layer: application.
 */

import {
  contentTypePath,
  entryPath,
  entryTranslationKey,
  fieldNameTranslationKey,
  isTranslatedKind,
  publishesPages,
  translatedValue,
  translationSource,
} from '@deservefirst/contracts';

import {
  mayPublish,
  readSeo,
  readTranslations,
  writeSeo,
  writeTranslations,
  type PublishRight,
  type SeoFields,
  type SeoPort,
  type EntityTranslations,
  type StoreLocalesPort,
  type TranslationPort,
  type TranslationRevisions,
  type TranslationSubject,
} from '../../../core/entity-toolkit';
import {
  checkedValue,
  ContentInvariantError,
  entryDisplayName,
  readFieldValue,
  translationTarget,
  valueCheck,
  type MetaobjectDefinition,
  type MetaobjectEntry,
} from '../domain';
import { CONTENT_EVENTS } from '../events';
import { entryIdentity, typeIdentity } from './content-type-ports';
import type { MetaobjectService } from './index';

interface Satellites {
  readonly seo: SeoPort;
  readonly translations: TranslationPort;
}

/** What a search listing shows before anybody writes one, and the address under it. */
export interface PageListing {
  readonly title: string;
  readonly description: string;
  readonly url: string;
}

/** By what each is translated under. Without a heading of its own the list is called what the type is. */
export const typeTexts = ({ name, settings, fields }: Pick<MetaobjectDefinition, 'name' | 'settings' | 'fields'>): ReadonlyMap<string, string> =>
  new Map([
    ['name', name],
    ...(settings.listTitle === null ? [] : [['listTitle', settings.listTitle] as const]),
    ...fields.map((field) => [fieldNameTranslationKey(field.key), field.name] as const),
  ]);

export class EntryPageService {
  constructor(
    private readonly metaobjects: MetaobjectService,
    private readonly parts: { readonly entries: Satellites; readonly types: Satellites },
    private readonly storeLocales: StoreLocalesPort,
    private readonly recordRedirect: (from: string, to: string) => Promise<void>,
    private readonly emit: (type: string, payload: Record<string, unknown>) => Promise<void>,
    private readonly slugify: (text: string) => string,
  ) {}

  // --- search listings ---------------------------------------------------------

  async entryListing(id: string): Promise<PageListing> {
    const { definition, entry } = await this.metaobjects.getEntry(id);
    const { seoTitleKey, seoDescriptionKey, address } = definition.settings;
    const words = (key: string | null) => (key !== null && typeof entry.values[key] === 'string' ? String(entry.values[key]) : '');
    return {
      title: words(seoTitleKey) || entryDisplayName(definition, entry),
      description: words(seoDescriptionKey),
      url: entryPath(address ?? definition.type, entry.handle),
    };
  }

  async typeListing(id: string): Promise<PageListing> {
    const { name, type, settings } = await this.metaobjects.getDefinition(id);
    return { title: settings.listTitle ?? name, description: '', url: contentTypePath(settings.address ?? type) };
  }

  async entrySeo(id: string): Promise<SeoFields> {
    await this.metaobjects.getEntry(id);
    return readSeo(this.parts.entries.seo, id);
  }

  async saveEntrySeo(id: string, fields: SeoFields, actor: PublishRight): Promise<SeoFields> {
    const { entry } = await this.metaobjects.getEntry(id);
    this.metaobjects.assertMayChange(entry, actor);
    return writeSeo(this.parts.entries.seo, id, fields, 'entries');
  }

  async typeSeo(id: string): Promise<SeoFields> {
    await this.metaobjects.getDefinition(id);
    return readSeo(this.parts.types.seo, id);
  }

  async saveTypeSeo(id: string, fields: SeoFields, actor: PublishRight): Promise<SeoFields> {
    await this.metaobjects.getDefinition(id);
    await this.metaobjects.assertMayChangeType(id, actor);
    return writeSeo(this.parts.types.seo, id, fields, 'content types');
  }

  // --- other languages ----------------------------------------------------------

  async entryTranslations(id: string, locale?: string | null): Promise<EntityTranslations> {
    const { definition, entry } = await this.metaobjects.getEntry(id);
    return readTranslations(this.entrySubject(definition, entry), id, locale);
  }

  async saveEntryTranslations(
    id: string,
    locale: string,
    sent: Readonly<Record<string, string>>,
    actor: PublishRight,
    revisions?: TranslationRevisions,
  ): Promise<EntityTranslations> {
    const { definition, entry } = await this.metaobjects.getEntry(id);
    this.metaobjects.assertMayChange(entry, actor);
    // Cleaned as the original is: it is printed in the same place, by the same theme.
    const targets = new Map(definition.fields.map((field) => [entryTranslationKey(field.key), translationTarget(field)]));
    // One allowance of time for the whole save, however many fields it holds.
    const check = valueCheck();
    const values = Object.fromEntries(
      Object.entries(sent).map(([field, value]) => {
        const target = targets.get(field);
        if (!target || !isTranslatedKind(target.type)) return [field, field === 'handle' ? this.slugify(value) : value];
        const stored = checkedValue(target, translatedValue(target.type, value), check);
        return [field, stored === null ? '' : translationSource(readFieldValue(target.type, stored))];
      }),
    );
    const before = await this.parts.entries.translations.forOwner(id, locale);
    const saved = await writeTranslations(this.entrySubject(definition, entry), id, locale, values, revisions);
    await this.emit(CONTENT_EVENTS.entryUpdated, {
      ...entryIdentity(definition, entry),
      previousHandle: entry.handle,
      wasVisible: this.metaobjects.isLive(entry),
    });

    const was = before.handle?.value.trim() ?? '';
    // What is kept, not what was sent: one sent back as it was read gives way to a newer one.
    const now = saved.entries.find(({ field }) => field === 'handle')?.value.trim() ?? '';
    // A redirect is public, whoever's draft it is for.
    if (mayPublish(actor) && was !== '' && now !== '' && was !== now && publishesPages(definition.settings)) {
      const at = (handle: string) => `/${locale.trim().toLowerCase()}${entryPath(definition.settings.address!, handle)}`;
      await this.recordRedirect(at(was), at(now));
    }
    return saved;
  }

  async typeTranslations(id: string, locale?: string | null): Promise<EntityTranslations> {
    return readTranslations(this.typeSubject(await this.metaobjects.getDefinition(id)), id, locale);
  }

  async saveTypeTranslations(
    id: string,
    locale: string,
    values: Readonly<Record<string, string>>,
    actor: PublishRight,
    revisions?: TranslationRevisions,
  ): Promise<EntityTranslations> {
    const definition = await this.metaobjects.getDefinition(id);
    await this.metaobjects.assertMayChangeType(id, actor);
    const saved = await writeTranslations(this.typeSubject(definition), id, locale, values, revisions);
    await this.emit(CONTENT_EVENTS.definitionUpdated, typeIdentity(definition));
    return saved;
  }

  private entrySubject(definition: MetaobjectDefinition, entry: MetaobjectEntry): TranslationSubject {
    const sources = new Map([
      ['handle', entry.handle],
      ...definition.fields
        .filter(({ type }) => isTranslatedKind(type))
        .map(({ key }): [string, string] => [entryTranslationKey(key), translationSource(entry.values[key])]),
    ]);
    return {
      port: this.parts.entries.translations,
      storeLocales: this.storeLocales,
      fields: definition.settings.translatable ? [...sources.keys()] : [],
      source: (field) => sources.get(field) ?? '',
      entity: 'entries',
    };
  }

  /** Everything about a type a visitor may read: what it, its list and its fields are called. */
  private typeSubject(definition: MetaobjectDefinition): TranslationSubject {
    const sources = typeTexts(definition);
    return {
      port: this.parts.types.translations,
      storeLocales: this.storeLocales,
      fields: definition.settings.translatable ? [...sources.keys()] : [],
      source: (field) => sources.get(field) ?? '',
      entity: 'content types',
    };
  }

  // --- where they are ------------------------------------------------------------

  /** An entry's own address. Refused when its type has no pages to preview it on. */
  async pathOf(id: string): Promise<string> {
    const { definition, entry } = await this.metaobjects.getEntry(id);
    const { settings } = definition;
    if (!publishesPages(settings)) {
      throw new ContentInvariantError('preview', 'entries of this type have no page', 'content.error.noEntryPages', { type: definition.name });
    }
    return entryPath(settings.address, entry.handle);
  }
}
