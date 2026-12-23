'use client';

/**
 * Web · components/MenuTranslations.tsx
 * A menu's title and labels in the store's other languages.
 *
 * On the same screen as the menu, so nothing half done in one is lost by going
 * to the other. Each is saved on its own: a translation is kept under the id of
 * a SAVED item, so an item added since the last save is named here as one that
 * cannot be translated yet.
 * Layer: web.
 */

import { BlockStack, Text, useTranslate } from '@deservefirst/ui';

import { readTranslations, saveTranslations } from '../app/actions/content-admin';
import { attempt } from '../lib/content-attempt';
import type { MenuDetailDto, MenuItemDto, ProductTranslationsDto } from '../lib/types';
import { TranslationsEditorPanel } from './TranslationsEditorPanel';

/** Every item under its id, by the way to it: `About > Team`. */
function pathsOf(items: readonly MenuItemDto[], above = ''): ReadonlyMap<string, string> {
  return new Map(
    items.flatMap((item) => {
      const path = `${above}${item.title}`;
      return [[item.id, path] as const, ...pathsOf(item.children, `${path} > `)];
    }),
  );
}

export function MenuTranslations({
  menu,
  items,
  translations,
  canManage,
  languagesUrl,
  readerLocale,
}: {
  /** As it was last saved. */
  readonly menu: MenuDetailDto;
  /** As it is being edited. */
  readonly items: readonly MenuItemDto[];
  readonly translations: ProductTranslationsDto;
  readonly canManage: boolean;
  readonly languagesUrl?: string;
  readonly readerLocale?: string;
}) {
  const t = useTranslate();
  const stored = pathsOf(menu.items);
  const unsaved = [...pathsOf(items)].filter(([id]) => !stored.has(id));

  return (
    <TranslationsEditorPanel
      translations={translations}
      emptyKey="menu.translations.none"
      readOnly={!canManage}
      languagesUrl={languagesUrl}
      readerLocale={readerLocale}
      changedOnly
      revision={menu.version}
      labelFor={(field) =>
        field === 'title'
          ? t('menu.translations.title')
          : t('menu.translations.label', { item: stored.get(field.slice('item:'.length)) ?? '' })
      }
      read={(locale) => attempt(() => readTranslations('menus', menu.id, locale))}
      save={(locale, values) => attempt(() => saveTranslations('menus', menu.id, locale, values))}
    >
      {unsaved.length > 0 ? (
        <ul className="df-oprows" aria-label={t('menu.translations.unsaved')}>
          {unsaved.map(([id, path]) => (
            <li key={id}>
              <BlockStack>
                <Text as="span" fontWeight="medium" breakWord>
                  {path || t('menu.item.untitled')}
                </Text>
                <Text as="span" tone="subdued" variant="bodySm">
                  {t('menu.translations.unsaved')}
                </Text>
              </BlockStack>
            </li>
          ))}
        </ul>
      ) : null}
    </TranslationsEditorPanel>
  );
}
