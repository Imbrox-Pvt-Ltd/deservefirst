'use client';

/**
 * Web · components/theme-editor/SettingsPanel.tsx
 * The settings of one section, one block, or the theme itself.
 * Layer: web.
 */

import { Banner, BlockStack, Text, useTranslate } from '@deservefirst/ui';

import { SettingRow } from './SettingRow';
import type { OpenDocument, Selection, ThemeAbout } from './types';

export function SettingsPanel({
  document,
  selection,
  about = null,
  disabled,
  onChange,
}: {
  readonly document: OpenDocument | undefined;
  readonly selection: Selection | null;
  /** What the template's pages are about, for fields to connect to. */
  readonly about?: ThemeAbout | null;
  readonly disabled: boolean;
  readonly onChange: (settingId: string, value: unknown) => void;
}) {
  const t = useTranslate();
  const section = document?.sections.find((entry) => entry.id === selection?.sectionId);
  const forTheme = document?.kind === 'settings';

  if (!document || !section) {
    return (
      <Text as="p" tone="subdued">
        {t(forTheme ? 'themes.editor.noThemeSettings' : 'themes.editor.select')}
      </Text>
    );
  }

  const schema = document.schemas[section.type];
  const block = section.blocks.find((entry) => entry.id === selection?.blockId);
  const part = block ? schema?.blocks?.find((entry) => entry.type === block.type) : schema;
  const values = (block ?? section).settings;
  const settings = part?.settings ?? [];

  return (
    <BlockStack gap="300">
      {forTheme ? null : (
        <Text as="h2" variant="headingMd">
          {part?.name ?? block?.type ?? section.type}
        </Text>
      )}
      {!schema ? (
        <Banner tone="warning">
          <Text as="p">
            {t('themes.editor.noSchema.lead')} <code>{section.type}</code>{' '}
            {t('themes.editor.noSchema.tail')}
          </Text>
        </Banner>
      ) : settings.length === 0 ? (
        <Text as="p" tone="subdued">
          {t(forTheme ? 'themes.editor.noThemeSettings' : 'themes.editor.noSettings')}
        </Text>
      ) : (
        settings.map((setting, index) => (
          <SettingRow
            key={`${section.id}:${block?.id ?? ''}:${setting.id ?? index}`}
            setting={setting}
            values={values}
            // A header and a footer are on every page, and so about none of them.
            about={document.kind === 'template' ? about : null}
            connectable={!forTheme}
            disabled={disabled}
            onChange={onChange}
          />
        ))
      )}
    </BlockStack>
  );
}
