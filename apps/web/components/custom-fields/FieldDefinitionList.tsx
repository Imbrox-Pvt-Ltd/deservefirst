'use client';

/**
 * Web · components/custom-fields/FieldDefinitionList.tsx
 * The fields one kind of record has, in the order its form shows them.
 *
 * Moving one is saved at once: it is the whole of what this screen changes, and
 * the order on the screen is the order that is stored, or it says that it is not.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import {
  DEFAULT_FIELD_NAMESPACE, READY_MADE_FIELDS, settingsPaths, type CustomFieldDefinition, type FieldOwner, type ReadyMadeField,
} from '@deservefirst/contracts';
import { Badge, Banner, BlockStack, Button, InlineStack, Link, SettingsCard, Text, useTranslate } from '@deservefirst/ui';

import { arrangeFields, saveFieldDefinition } from '../../app/actions/custom-fields';
import { attempt } from '../../lib/content-attempt';
import { fieldPath } from '../../lib/custom-data-paths';
import { useRefusalText, type Refusal } from '../content/SaveFrame';
import { ErasedFields, type ErasedFieldDto } from './ErasedFields';
import { HiddenFields, type HiddenFieldDto } from './HiddenFields';
import { bringsBack } from './held-fields';

export function FieldDefinitionList({
  handle,
  owner,
  fields,
  hidden,
  erased,
  canPublish,
}: {
  readonly handle: string;
  readonly owner: FieldOwner;
  readonly fields: readonly CustomFieldDefinition[];
  readonly hidden: readonly HiddenFieldDto[];
  readonly erased: readonly ErasedFieldDto[];
  readonly canPublish: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const text = useRefusalText();
  const [pending, startTransition] = useTransition();
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const heading = t(`customField.owner.${owner}`);
  const missing = READY_MADE_FIELDS[owner].filter(
    ({ key }) => !fields.some((field) => field.namespace === DEFAULT_FIELD_NAMESPACE && field.key === key),
  );

  const run = (work: () => ReturnType<typeof arrangeFields> | ReturnType<typeof saveFieldDefinition>) =>
    startTransition(async () => {
      const result = await attempt<unknown>(work);
      setRefusal(result.ok ? null : result);
      router.refresh();
    });
  const move = (from: number, to: number) => {
    const ids = fields.map(({ id }) => id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    run(() => arrangeFields(owner, ids));
  };
  const add = ({ key, type, rules }: ReadyMadeField) =>
    run(() => saveFieldDefinition(null, { owner, key, type, name: t(`readyMade.field.${key}`), ...(rules ? { rules } : {}) }));

  return (
    <BlockStack gap="400">
      <SettingsCard title={heading}>
        <BlockStack gap="400">
          <Link url={settingsPaths.customData(handle)}>{t('customField.back')}</Link>
          <Text as="p" tone="subdued" variant="bodySm">
            {t(`customField.lead.${owner}`)}
          </Text>
          <div role="alert">
            {refusal ? (
              <Banner tone="critical" title={t('state.saveFailed')}>
                <Text as="p">{text(refusal)}</Text>
              </Banner>
            ) : null}
          </div>
          {fields.length === 0 ? <Text as="p">{t('customField.none')}</Text> : null}
          {fields.map((field, at) => (
            <InlineStack key={field.id} align="space-between" blockAlign="center" gap="200">
              <BlockStack gap="50">
                <InlineStack gap="200" blockAlign="center">
                  <Link url={fieldPath(handle, owner, field.id)}>{field.name}</Link>
                  <Badge>{t(`metaobject.fieldType.${field.type}`)}</Badge>
                  {field.onStorefront ? null : <Badge tone="info">{t('customField.private')}</Badge>}
                  {field.pinned ? null : <Badge>{t('customField.unpinned')}</Badge>}
                </InlineStack>
                <Text as="p" tone="subdued" variant="bodySm" breakWord>
                  {field.namespace}.{field.key}
                </Text>
              </BlockStack>
              <InlineStack gap="100">
                <Button size="slim" disabled={pending || at === 0} accessibilityLabel={t('customField.entry.up', { name: field.name })} onClick={() => move(at, at - 1)}>
                  ↑
                </Button>
                <Button size="slim" disabled={pending || at === fields.length - 1} accessibilityLabel={t('customField.entry.down', { name: field.name })} onClick={() => move(at, at + 1)}>
                  ↓
                </Button>
              </InlineStack>
            </InlineStack>
          ))}
          <Link url={settingsPaths.createMetafieldDefinition(handle, owner)}>{t('customField.add')}</Link>
        </BlockStack>
      </SettingsCard>

      {missing.length > 0 ? (
        <SettingsCard title={t('readyMade.fields')}>
          <BlockStack gap="300">
            <Text as="p" tone="subdued" variant="bodySm">{t('readyMade.fields.lead')}</Text>
            {missing.map((field) => {
              const back = !canPublish && bringsBack(hidden, { ...field, namespace: DEFAULT_FIELD_NAMESPACE });
              return (
                <BlockStack key={field.key} gap="100">
                  <InlineStack align="space-between" blockAlign="center" gap="200">
                    <InlineStack gap="200" blockAlign="center">
                      <Text as="span">{t(`readyMade.field.${field.key}`)}</Text>
                      <Badge>{t(`metaobject.fieldType.${field.type}`)}</Badge>
                    </InlineStack>
                    <Button size="slim" disabled={pending || back} accessibilityLabel={t('readyMade.add.named', { name: t(`readyMade.field.${field.key}`) })} onClick={() => add(field)}>
                      {t('readyMade.add')}
                    </Button>
                  </InlineStack>
                  {back ? <Text as="p" tone="subdued" variant="bodySm">{t('customField.held.back')}</Text> : null}
                </BlockStack>
              );
            })}
          </BlockStack>
        </SettingsCard>
      ) : null}

      <HiddenFields from={{ owner }} fields={hidden} held={canPublish ? false : 'filled'} />
      <ErasedFields erased={erased} />
    </BlockStack>
  );
}
