'use client';

/**
 * Web · components/content-types/ReadyMadeTypes.tsx
 * Content types somebody can add in one step and then change like their own.
 *
 * Their names are written in the language of whoever adds them, once, and are
 * the store's from then on. A store that already has a type of that name keeps
 * it as it is: the new one gets the next free name, and this says so first.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { READY_MADE_TYPES, freeTypeName, storePaths, type ReadyMadeType } from '@deservefirst/contracts';
import { Banner, BlockStack, Button, Card, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import { createContentType } from '../../app/actions/custom-fields';
import { attempt } from '../../lib/content-attempt';
import { useRefusalText, type Refusal } from '../content/SaveFrame';

export function ReadyMadeTypes({ handle, taken }: { readonly handle: string; readonly taken: readonly string[] }) {
  const t = useTranslate();
  const router = useRouter();
  const text = useRefusalText();
  const [pending, startTransition] = useTransition();
  const [refusal, setRefusal] = useState<Refusal | null>(null);

  const add = (made: ReadyMadeType, type: string) =>
    startTransition(async () => {
      const result = await attempt(() =>
        createContentType({
          type,
          name: t(`readyMade.type.${made.type}`),
          displayNameKey: made.displayNameKey,
          settings: made.settings,
          fields: made.fields.map((field) => ({ ...field, name: t(`readyMade.field.${field.key}`) })),
        }),
      );
      setRefusal(result.ok ? null : result);
      if (result.data) router.push(storePaths.metaobject(handle, result.data.id));
    });

  return (
    <Card>
      <BlockStack gap="300">
        <Text as="h2" variant="headingSm">{t('readyMade.types')}</Text>
        <Text as="p" tone="subdued" variant="bodySm">{t('readyMade.types.lead')}</Text>
        <div role="alert">
          {refusal ? (
            <Banner tone="critical" title={t('state.saveFailed')}>
              <Text as="p">{text(refusal)}</Text>
            </Banner>
          ) : null}
        </div>
        {READY_MADE_TYPES.map((made) => {
          const name = t(`readyMade.type.${made.type}`);
          const type = freeTypeName(made.type, taken);
          return (
            <InlineStack key={made.type} align="space-between" blockAlign="center" gap="200">
              <BlockStack gap="50">
                <Text as="span">{name}</Text>
                <Text as="span" tone="subdued" variant="bodySm">
                  {made.fields.map(({ key }) => t(`readyMade.field.${key}`)).join(', ')}
                </Text>
                {type === made.type ? null : (
                  <Text as="span" variant="bodySm">{t('readyMade.taken', { type: made.type, free: type })}</Text>
                )}
              </BlockStack>
              <Button size="slim" disabled={pending} accessibilityLabel={t('readyMade.add.named', { name })} onClick={() => add(made, type)}>
                {t('readyMade.add')}
              </Button>
            </InlineStack>
          );
        })}
      </BlockStack>
    </Card>
  );
}
