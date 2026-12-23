/**
 * Content · application/entry-translations.ts
 * An entry in the store's other languages: its address, and each field of words.
 *
 * Which fields there are is the merchant's, so the list comes from the type and
 * not from the platform. A translation follows the rules of the field it
 * translates: it is printed in the same place, by the same theme.
 * Layer: application.
 */

import { entryPath, entryTranslationKey, publishesPages } from '@deservefirst/contracts';

import {
  readTranslations,
  slugifyHandle,
  writeTranslations,
  type EntityTranslations,
  type StoreLocalesPort,
  type TranslationPort,
  type TranslationSubject,
} from '../../../core/entity-toolkit';
import {
  checkedValue,
  entryTarget,
  type MetaobjectDefinition,
  type MetaobjectEntry,
  type MetaobjectFieldDefinition,
} from '../domain';
import type { MetaobjectService } from './index';

/** The kinds of field that hold words. A number or a date is the same in every language. */
const WORDS: readonly string[] = ['single_line_text', 'multi_line_text', 'rich_text'];

const wordFields = (definition: MetaobjectDefinition): readonly MetaobjectFieldDefinition[] =>
  definition.fields.filter(({ type }) => WORDS.includes(type));

/** What an entry of this type may be translated in; nothing when the type switched it off. */
export const entryTranslatable = (definition: MetaobjectDefinition): readonly string[] =>
  definition.settings.translatable
    ? [
        ...(publishesPages(definition.settings) ? ['handle'] : []),
        ...wordFields(definition).map(({ key }) => entryTranslationKey(key)),
      ]
    : [];

export class EntryTranslations {
  constructor(
    private readonly entries: Pick<MetaobjectService, 'getEntry' | 'entryChanged'>,
    private readonly port: TranslationPort,
    private readonly storeLocales: StoreLocalesPort,
    private readonly recordRedirect?: (from: string, to: string) => Promise<unknown>,
  ) {}

  async read(id: string, locale?: string | null): Promise<EntityTranslations> {
    const { definition, entry } = await this.entries.getEntry(id);
    return readTranslations(this.subject(definition, entry), id, locale);
  }

  async write(id: string, locale: string, values: Readonly<Record<string, string>>): Promise<EntityTranslations> {
    const { definition, entry } = await this.entries.getEntry(id);
    const before = await this.port.forOwner(id, locale);
    const saved = await writeTranslations(this.subject(definition, entry), id, locale, {
      ...values,
      ...this.cleaned(definition, values),
    });
    await this.entries.entryChanged(definition, entry);

    const was = before.handle?.value?.trim() ?? '';
    const now = saved.entries.find(({ field }) => field === 'handle')?.value.trim() ?? '';
    // Only an address that already existed moves; the first translation makes one.
    if (this.recordRedirect && was !== '' && now !== '' && was !== now && publishesPages(definition.settings)) {
      const prefix = `/${locale.trim().toLowerCase()}`;
      const { address } = definition.settings;
      await this.recordRedirect(prefix + entryPath(address, was), prefix + entryPath(address, now));
    }
    return saved;
  }

  /** Each by its own field's rules, so a refusal names the field somebody typed in. */
  private cleaned(definition: MetaobjectDefinition, values: Readonly<Record<string, string>>): Record<string, string> {
    const clean: Record<string, string> = {};
    if (values.handle !== undefined) clean.handle = slugifyHandle(values.handle);
    for (const field of wordFields(definition)) {
      const name = entryTranslationKey(field.key);
      if (values[name] !== undefined) clean[name] = checkedValue({ ...entryTarget(field), pointer: name }, values[name]) ?? '';
    }
    return clean;
  }

  private subject(definition: MetaobjectDefinition, entry: MetaobjectEntry): TranslationSubject {
    return {
      port: this.port,
      storeLocales: this.storeLocales,
      fields: entryTranslatable(definition),
      source: (field) => {
        if (field === 'handle') return entry.handle;
        const key = wordFields(definition).find((one) => entryTranslationKey(one.key) === field)?.key;
        const value = key === undefined ? undefined : entry.values[key];
        return typeof value === 'string' ? value : '';
      },
      entity: 'content entries',
    };
  }
}
