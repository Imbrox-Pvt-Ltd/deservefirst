'use client';

/**
 * Web · components/settings-pages/ShopFields.tsx
 * The store's own fields on the shop itself, which a theme reads as
 * `shop.metafields`. Layer: web.
 */

import { settingsPaths } from '@deservefirst/contracts';
import { Banner, Button, EmptyState, SettingsCard, Text, useTranslate } from '@deservefirst/ui';

import { saveShopFields } from '../../app/actions/settings-pages';
import { fieldForm, fieldsPatch, type FieldValues } from '../../lib/custom-field-form';
import type { SettingsPage } from '../../lib/settings-pages';
import { SaveFrame } from '../content/SaveFrame';
import { FieldsCard, useFieldData } from '../custom-fields/FieldsCard';
import { useSettingsForm } from './use-settings-form';

export function ShopFields({ handle, page, canManage }: {
  readonly handle: string;
  readonly page: Extract<SettingsPage, { kind: 'metafields' }>;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const fields = useFieldData('shop', page.fields, page.shopId);
  const { form, set, errorFor, frame } = useSettingsForm<{ fields: FieldValues }, { values: FieldValues }>({
    given: { fields: fieldForm(page.fields.values) },
    send: (typed, saved) => saveShopFields(fieldsPatch(saved.fields, typed.fields).fields ?? {}),
    formOf: ({ values }) => ({ fields: fieldForm(values) }),
  });

  if (page.fields.definitions.length === 0) {
    return (
      <SettingsCard>
        <EmptyState heading={t('settings.shopFields.empty')} description={t('settings.shopFields.empty.help')} />
        {page.mayDefine ? (
          <div style={{ display: 'flex', justifyContent: 'center', paddingBlockEnd: 16 }}>
            <Button variant="primary" url={settingsPaths.createMetafieldDefinition(handle, 'shop')}>
              {t('customField.addDefinition')}
            </Button>
          </div>
        ) : (
          <Text as="p" tone="subdued" alignment="center">{t('settings.shopFields.empty.ask')}</Text>
        )}
      </SettingsCard>
    );
  }
  return (
    <SaveFrame {...frame}>
      {canManage ? null : <Banner tone="info">{t('settings.general.readOnly')}</Banner>}
      <FieldsCard
        handle={handle}
        fields={fields}
        value={form.fields}
        disabled={!canManage || frame.saving}
        onChange={(next) => set({ fields: next })}
        errorFor={errorFor}
      />
    </SaveFrame>
  );
}
