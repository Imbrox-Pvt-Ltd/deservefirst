'use client';

/**
 * Web · components/theme-editor/ConnectedSetting.tsx
 * A setting that shows a field: which one, whether it still works, and the way
 * back to a fixed value.
 *
 * The page falls back to the fixed value by itself, so a field that was
 * deleted costs the visitor nothing. The merchant still has to hear of it,
 * and this is where they look.
 * Layer: web.
 */

import { fixedKey, sourcesIn, type SettingSource } from '@deservefirst/contracts';
import { BlockStack, Box, Button, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import type { ThemeAbout } from './types';
import type { SettingDefinition } from './SettingInput';
import { useChosen, type Chosen } from './use-chosen';

export { fixedKey };

/** The missing half of `useChosen`: false until the answer is in. */
const gone = (chosen: readonly Chosen[] | null): boolean => chosen?.[0]?.match === null;

function SourceLine({
  source,
  setting,
  about,
}: {
  readonly source: SettingSource;
  readonly setting: SettingDefinition;
  readonly about: ThemeAbout | null;
}) {
  const t = useTranslate();
  const fits = { fits: setting.type, ...(setting.metaobject_type ? { entryType: setting.metaobject_type } : {}) };
  const ownType = source.from === 'entry' ? about?.contentType : source.from === 'named' ? source.type : undefined;
  const key = source.from === 'record' ? `${source.namespace}.${source.key}` : source.from === 'attribute' ? '' : source.key;
  const known = key !== '' && (source.from === 'record' || ownType !== undefined && ownType !== null);
  const field = useChosen(
    'content_field',
    known ? [key] : [],
    source.from === 'record' ? { ...fits, record: source.record } : { ...fits, of: ownType ?? undefined },
  );
  const entry = useChosen(
    'entry',
    source.from === 'named' ? [source.handle] : [],
    source.from === 'named' ? { of: source.type } : {},
  );

  const place =
    source.from === 'named'
      ? (entry?.[0]?.match?.title ?? source.handle)
      : source.from === 'entry'
        ? t('themes.connect.from.entry')
        : t(`themes.connect.from.${source.record}`);
  const name = source.from === 'attribute' ? source.name : (field?.[0]?.match?.title ?? key);
  const elsewhere =
    about !== null &&
    ((source.from === 'entry' && about.record !== 'entry') ||
      ((source.from === 'record' || source.from === 'attribute') && about.record !== source.record));
  const problem = elsewhere
    ? 'themes.connect.elsewhere'
    : gone(entry)
      ? 'themes.connect.entryMissing'
      : known && gone(field)
        ? 'themes.connect.fieldMissing'
        : entry?.[0]?.match?.published === false
          ? 'themes.connect.entryHidden'
          : null;

  return (
    <BlockStack gap="0">
      <Text as="span" variant="bodySm" fontWeight="medium">
        {place} › {name}
      </Text>
      {problem ? (
        <Text as="p" variant="bodySm" tone="critical">
          {t(problem)}
        </Text>
      ) : null}
    </BlockStack>
  );
}

export function ConnectedSetting({
  setting,
  value,
  fixed,
  about,
  disabled,
  onChange,
  onDisconnect,
}: {
  readonly setting: SettingDefinition;
  readonly value: string;
  /** What it held before, which shows while the field is empty. */
  readonly fixed: unknown;
  readonly about: ThemeAbout | null;
  readonly disabled: boolean;
  onChange(): void;
  onDisconnect(): void;
}) {
  const t = useTranslate();
  const label = setting.label ?? setting.id ?? '';
  return (
    <div role="group" aria-label={label} data-connect>
      <BlockStack gap="150">
        <Text as="span" variant="bodyMd">
          {label}
        </Text>
        <Box borderWidth="025" borderColor="brand" padding="200" borderRadius="200">
          <BlockStack gap="200">
            <Text as="span" variant="bodyXs" tone="subdued">
              {t('themes.connect.shows')}
            </Text>
            {sourcesIn(value).map((source, index) => (
              <SourceLine key={index} source={source} setting={setting} about={about} />
            ))}
            {typeof fixed === 'string' && fixed !== '' && !fixed.includes('<') ? (
              <Text as="p" variant="bodySm" tone="subdued">
                {t('themes.connect.whileEmpty', { value: fixed })}
              </Text>
            ) : null}
            <InlineStack gap="150">
              <Button
                size="slim"
                disabled={disabled}
                onClick={onChange}
                accessibilityLabel={t('kit.about', { name: t('themes.connect.change'), value: label })}
              >
                {t('themes.connect.change')}
              </Button>
              <Button
                size="slim"
                variant="tertiary"
                disabled={disabled}
                onClick={onDisconnect}
                accessibilityLabel={t('kit.about', { name: t('themes.connect.disconnect'), value: label })}
              >
                {t('themes.connect.disconnect')}
              </Button>
            </InlineStack>
          </BlockStack>
        </Box>
        {setting.info ? (
          <Text as="p" variant="bodySm" tone="subdued">
            {setting.info}
          </Text>
        ) : null}
      </BlockStack>
    </div>
  );
}
