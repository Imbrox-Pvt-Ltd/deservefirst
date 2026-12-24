'use client';

/**
 * Web · components/theme-editor/SettingsPanel.tsx
 * The settings of one section, one block, or the theme itself.
 * Layer: web.
 */

import { Banner, BlockStack, Button, Text, useTranslate } from '@deservefirst/ui';

import { themeMessage } from '../../lib/theme-messages';
import { samePlace, type Held } from './held-settings';
import { SettingRow } from './SettingRow';
import { partLabel, type OpenDocument, type Selection, type ThemeAbout } from './types';

export function SettingsPanel({
  document,
  selection,
  about = null,
  held = [],
  onRemove,
  onChange,
}: {
  readonly document: OpenDocument | undefined;
  readonly selection: Selection | null;
  /** What the template's pages are about, for fields to connect to. */
  readonly about?: ThemeAbout | null;
  /** What was typed here and not taken. */
  readonly held?: Held;
  /** Takes the section or block away. Absent while that cannot be done. */
  readonly onRemove?: () => void;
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
  const place = { path: document.path, sectionId: section.id, blockId: block?.id ?? null };

  return (
    <BlockStack gap="300">
      {forTheme ? null : (
        <Text as="h2" variant="headingMd">
          {partLabel(block ?? section, part?.name)}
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
        settings.map((setting, index) => {
          const problem = held.find((entry) => entry.settingId === setting.id && samePlace(entry, place))?.refusal;
          return (
            <BlockStack gap="100" key={`${section.id}:${block?.id ?? ''}:${setting.id ?? index}`}>
              <SettingRow
                setting={setting}
                values={values}
                // A header and a footer are on every page, and so about none of them.
                about={document.kind === 'template' ? about : null}
                connectable={!forTheme}
                onChange={onChange}
              />
              <div role="alert">
                {problem ? (
                  <Text as="p" tone="critical" variant="bodySm">
                    {[
                      problem.reason ? t(problem.reason, problem.params) : themeMessage(t, problem),
                      ...(problem.problems ?? []).map(({ detail }) => detail),
                    ].join(' ')}
                  </Text>
                ) : null}
              </div>
            </BlockStack>
          );
        })
      )}
      {forTheme || !onRemove ? null : (
        <div>
          <Button size="slim" variant="tertiary" onClick={onRemove}>
            {t(block ? 'themes.editor.removeBlockLong' : 'themes.editor.removeSection')}
          </Button>
        </div>
      )}
    </BlockStack>
  );
}
