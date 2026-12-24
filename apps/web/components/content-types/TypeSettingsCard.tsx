'use client';

/**
 * Web · components/content-types/TypeSettingsCard.tsx
 * What a content type does beyond holding fields: which of them name and
 * picture an entry, who may read its entries, and pages of its own.
 *
 * Part of the one form of a new type and of one that exists, so its Save sends
 * these with the fields.
 * Settings that need pages are only asked while pages are on; what was set is
 * kept, because turning pages on again should bring the same addresses back.
 * Layer: web.
 */

import {
  CONTENT_TYPE_LIMITS, ENTRY_ORDERS, contentTypePath, mixesScripts, publishesPages, type ContentTypeSettings, type EntryOrder,
} from '@deservefirst/contracts';
import { BlockStack, Card, Checkbox, Select, Text, TextField, useTranslate } from '@deservefirst/ui';

import { addressFrom, canName } from '../../lib/content-type-form';
import type { MetaobjectFieldDto } from '../../lib/types';

const DESCRIBES: readonly string[] = ['single_line_text', 'multi_line_text', 'rich_text'];

export function TypeSettingsCard({
  typeName,
  fields,
  saved,
  value,
  displayKey,
  disabled,
  redirects,
  listTemplates,
  onChange,
  onDisplayKey,
  onRedirects,
  errorFor,
}: {
  readonly typeName: string;
  readonly fields: readonly MetaobjectFieldDto[];
  readonly saved: ContentTypeSettings;
  readonly value: ContentTypeSettings;
  /** The field entries are named by. */
  readonly displayKey: string;
  readonly disabled: boolean;
  /** Whether old addresses keep leading to the pages when the address moves. */
  readonly redirects: boolean;
  /** The live theme's templates for the list of this type. Null when they cannot be read. */
  readonly listTemplates: readonly string[] | null;
  onChange(value: ContentTypeSettings): void;
  onDisplayKey(key: string): void;
  onRedirects(value: boolean): void;
  errorFor(setting: keyof ContentTypeSettings): string | undefined;
}) {
  const t = useTranslate();
  const set = (patch: Partial<ContentTypeSettings>) => onChange({ ...value, ...patch });
  const pages = value.hasPages && value.onStorefront;
  const moved = pages && publishesPages(saved) && value.address !== null && value.address !== saved.address;

  /** What each setting is called, and what it does. */
  const say = (setting: string, more = '') => t(`contentType.${setting}${more}`);

  /** A template this type names and the live theme does not have. */
  const gone =
    listTemplates !== null && value.listTemplateSuffix !== null && !listTemplates.includes(value.listTemplateSuffix);

  /** One of this type's own fields, or none. */
  const field = (
    setting: 'seoTitleKey' | 'seoDescriptionKey' | 'thumbnailKey',
    fits: (field: MetaobjectFieldDto) => boolean,
  ) => (
    <Select
      label={say(setting)}
      helpText={say(setting, '.help')}
      value={value[setting] ?? ''}
      disabled={disabled}
      error={errorFor(setting)}
      onChange={(key) => set({ [setting]: key || null })}
      options={[
        { value: '', label: say(setting, '.none') },
        ...fields.filter(fits).map((one) => ({ value: one.key, label: one.name })),
      ]}
    />
  );

  return (
    <BlockStack gap="400">
      <Card>
        <BlockStack gap="400">
          <Text as="h2" variant="headingSm">{t('contentType.fieldOptions')}</Text>
          <Select
            label={t('metaobject.displayName')}
            helpText={t('metaobject.displayName.help')}
            // A field's name is what the merchant typed, so it is never translated.
            options={fields.filter(({ key, type }) => key === displayKey || canName(type)).map(({ key, name }) => ({ value: key, label: name || key }))}
            value={displayKey}
            disabled={disabled}
            onChange={onDisplayKey}
          />
          {field('thumbnailKey', ({ type }) => type === 'file_reference')}
        </BlockStack>
      </Card>
      <Card>
        <BlockStack gap="400">
          <Text as="h2" variant="headingSm">{t('contentType.options')}</Text>
          <Checkbox
            label={t('contentType.onStorefront')}
            helpText={t('contentType.onStorefront.help')}
            checked={value.onStorefront}
            disabled={disabled}
            onChange={(onStorefront) => set({ onStorefront })}
          />
          <Checkbox
            label={t('contentType.hasPages')}
            helpText={t(value.onStorefront ? 'contentType.hasPages.help' : 'contentType.hasPages.private')}
            checked={value.hasPages}
            disabled={disabled}
            onChange={(hasPages) =>
              set({ hasPages, address: value.address ?? (hasPages ? addressFrom(typeName) || null : null) })
            }
          />
          {value.hasPages ? (
            <>
              <TextField
                label={t('contentType.address')}
                value={value.address ?? ''}
                maxLength={CONTENT_TYPE_LIMITS.address}
                autoComplete="off"
                disabled={disabled}
                error={errorFor('address')}
                helpText={[
                  pages && value.address
                    ? t('contentType.address.help', { path: contentTypePath(value.address) })
                    : null,
                  moved ? t('contentType.address.moved') : null,
                  mixesScripts(value.address ?? '') ? t('cms.address.mixed') : null,
                ].filter(Boolean).join(' ') || undefined}
                onChange={(address) => set({ address: address || null })}
              />
              {moved ? (
                <Checkbox
                  label={t('contentType.address.redirect')}
                  helpText={t(redirects ? 'contentType.address.redirect.help' : 'contentType.address.redirect.off', {
                    from: contentTypePath(saved.address),
                    to: contentTypePath(value.address),
                  })}
                  checked={redirects}
                  disabled={disabled}
                  onChange={onRedirects}
                />
              ) : null}
              <TextField
                label={t('contentType.listTitle')}
                value={value.listTitle ?? ''}
                placeholder={typeName}
                maxLength={255}
                autoComplete="off"
                disabled={disabled}
                error={errorFor('listTitle')}
                helpText={t('contentType.listTitle.help')}
                onChange={(listTitle) => set({ listTitle: listTitle || null })}
              />
              <Select
                label={t('contentType.order')}
                value={value.order}
                disabled={disabled}
                onChange={(order) => set({ order: order as EntryOrder })}
                options={ENTRY_ORDERS.map((order) => ({ value: order, label: t(`contentType.order.${order}`) }))}
              />
              {listTemplates === null ? null : (
                <Select
                  label={t('contentType.listTemplateSuffix')}
                  helpText={t(gone ? 'contentType.listTemplateSuffix.gone' : 'contentType.listTemplateSuffix.help')}
                  value={value.listTemplateSuffix ?? ''}
                  disabled={disabled}
                  error={errorFor('listTemplateSuffix')}
                  onChange={(suffix) => set({ listTemplateSuffix: suffix || null })}
                  options={[
                    { value: '', label: t('contentType.listTemplateSuffix.none') },
                    ...listTemplates.map((name) => ({ value: name, label: name })),
                    // Kept in view: saving another setting must not quietly change this one.
                    ...(gone
                      ? [{
                          value: value.listTemplateSuffix!,
                          label: t('contentType.listTemplateSuffix.missing', { name: value.listTemplateSuffix! }),
                        }]
                      : []),
                  ]}
                />
              )}
              {field('seoTitleKey', ({ type }) => DESCRIBES.includes(type))}
              {field('seoDescriptionKey', ({ type }) => DESCRIBES.includes(type))}
            </>
          ) : null}
          <Checkbox
            label={t('contentType.translatable')}
            helpText={t('contentType.translatable.help')}
            checked={value.translatable}
            disabled={disabled}
            onChange={(translatable) => set({ translatable })}
          />
        </BlockStack>
      </Card>
    </BlockStack>
  );
}
