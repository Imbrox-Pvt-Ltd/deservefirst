'use client';

/**
 * Web · components/content-types/TypeTranslations.tsx
 * What a content type, its list and its fields are called in the store's other
 * languages. Saved by itself, beside the form of the type.
 * Layer: web.
 */

import { fieldNameTranslationKey } from '@deservefirst/contracts';
import { useTranslate } from '@deservefirst/ui';

import { readTypeTranslations, saveTypeTranslations } from '../../app/actions/content-type-translations';
import { attempt } from '../../lib/content-attempt';
import type { MetaobjectDefinitionDto, ProductTranslationsDto } from '../../lib/types';
import { TranslationsEditorPanel } from '../TranslationsEditorPanel';

export function TypeTranslations({ definition, translations, readOnly }: {
  readonly definition: MetaobjectDefinitionDto;
  readonly translations: ProductTranslationsDto;
  readonly readOnly: boolean;
}) {
  const t = useTranslate();
  const named = new Map(definition.fields.map(({ key, name }) => [fieldNameTranslationKey(key), name]));
  const labelFor = (text: string) =>
    text === 'name' ? t('contentType.translations.name')
      : text === 'listTitle' ? t('contentType.listTitle')
        : t('contentType.translations.field', { name: named.get(text) ?? text });
  return (
    <TranslationsEditorPanel
      translations={translations}
      emptyKey="contentType.translations.none"
      readOnly={readOnly}
      changedOnly
      // Its fields and their names are asked for again once the type was saved.
      revision={definition.version}
      labelFor={labelFor}
      read={(locale) => attempt(() => readTypeTranslations(definition.id, locale))}
      save={(locale, values, revisions) => attempt(() => saveTypeTranslations(definition.id, locale, values, revisions))}
    />
  );
}
