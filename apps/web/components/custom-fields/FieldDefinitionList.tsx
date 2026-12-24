'use client';

/**
 * Web · components/custom-fields/FieldDefinitionList.tsx
 * The fields one kind of record has, in the order its form shows them.
 *
 * Moving one and pinning one are saved at once: they are the whole of what this
 * screen changes, and it shows what is stored, or says that it does not.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import {
  DEFAULT_FIELD_NAMESPACE, READY_MADE_FIELDS, settingsPaths, type CustomFieldDefinition, type FieldOwner, type ReadyMadeField,
} from '@deservefirst/contracts';
import { Badge, Banner, BlockStack, Button, InlineStack, Link, SettingsCard, Text, toast, useTranslate } from '@deservefirst/ui';

import { arrangeFields, saveFieldDefinition } from '../../app/actions/custom-fields';
import { attempt } from '../../lib/content-attempt';
import { fieldPath } from '../../lib/custom-data-paths';
import { useRefusalText, type Refusal } from '../content/SaveFrame';
import { ErasedFields, type ErasedFieldDto } from './ErasedFields';
import { HiddenFields, type HiddenFieldDto } from './HiddenFields';
import { bringsBack } from './held-fields';
import { GROWS } from './field-parts';
import { OrderHandle } from './OrderHandle';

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
      if (result.ok) toast(t('state.saved'));
      router.refresh();
    });
  /** As a form shows them: the pinned ones, then the rest. Each is moved among its own. */
  const groups = [true, false]
    .map((pinned) => ({ pinned, of: fields.filter((field) => field.pinned === pinned) }))
    .filter(({ of }) => of.length > 0);
  const move = (of: readonly CustomFieldDefinition[], from: number, to: number) => {
    const next = [...of];
    next.splice(to, 0, ...next.splice(from, 1));
    run(() => arrangeFields(owner, groups.flatMap((group) => (group.of === of ? next : group.of)).map(({ id }) => id)));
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
          {groups.map(({ pinned, of }) => (
            <BlockStack key={String(pinned)} gap="200">
              {groups.length > 1 || !pinned ? (
                <Text as="h3" variant="headingSm">{t(pinned ? 'customField.group.pinned' : 'customField.group.unpinned')}</Text>
              ) : null}
              <div data-order>
                {of.map((field, at) => (
                  <DefinitionRow
                    key={field.id}
                    href={fieldPath(handle, owner, field.id)}
                    field={field}
                    at={at}
                    count={of.length}
                    pending={pending}
                    onMove={(to) => move(of, at, to)}
                    onPin={() => run(() => saveFieldDefinition({ id: field.id, version: field.version }, { pinned: !field.pinned }))}
                  />
                ))}
              </div>
            </BlockStack>
          ))}
          <div>
            <Button url={settingsPaths.createMetafieldDefinition(handle, owner)}>{t('customField.addDefinition')}</Button>
          </div>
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

function DefinitionRow({ href, field, at, count, pending, onMove, onPin }: {
  readonly href: string;
  readonly field: CustomFieldDefinition;
  readonly at: number;
  readonly count: number;
  readonly pending: boolean;
  onMove(to: number): void;
  onPin(): void;
}) {
  const t = useTranslate();
  const [over, setOver] = useState<number | null>(null);
  return (
    <div data-order-row style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '6px 0' }}>
      <OrderHandle name={field.name} at={at} count={count} disabled={pending} onMove={onMove} onOver={setOver} />
      <div style={GROWS}>
        <Link url={href}>{field.name}</Link>
        <Text as="p" tone="subdued" variant="bodySm" breakWord>
          {over === null || over === at ? `${field.namespace}.${field.key}` : t('customField.order.to', { position: over + 1 })}
        </Text>
      </div>
      <Text as="span" tone="subdued">{t(`metaobject.fieldType.${field.type}`)}</Text>
      {field.onStorefront ? null : <Badge tone="info">{t('customField.private')}</Badge>}
      <Button
        icon={field.pinned ? 'pin-filled' : 'pin'}
        variant="tertiary"
        disabled={pending}
        accessibilityLabel={t('kit.about', { name: field.name, value: t(field.pinned ? 'customField.unpin' : 'customField.pin') })}
        onClick={onPin}
      />
    </div>
  );
}
