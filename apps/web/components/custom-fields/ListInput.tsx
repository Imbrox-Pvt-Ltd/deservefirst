'use client';

/**
 * Web · components/custom-fields/ListInput.tsx
 * Several values of one kind, one under another, in an order somebody chose.
 * Layer: web.
 */

import { useEffect, useRef } from 'react';

import { CUSTOM_FIELD_LIMITS, itemKind } from '@deservefirst/contracts';
import { BlockStack, Button, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import type { FieldInputProps } from './FieldInput';
import { GROWS, ItemButtons, Said } from './field-parts';
import { ValueInput } from './ValueInput';

export function ListInput({ field, value, labelHidden, disabled, error, helpText, onChange }: FieldInputProps & { readonly helpText: string }) {
  const t = useTranslate();
  const items: readonly unknown[] = Array.isArray(value) ? value : [];
  const rows = useRef<HTMLDivElement>(null);
  const added = useRef(false);
  const max = field.rules?.listMax ?? CUSTOM_FIELD_LIMITS.list;

  useEffect(() => {
    if (!added.current) return;
    added.current = false;
    rows.current?.querySelector<HTMLElement>(':scope > :last-child :is(input, select, textarea)')?.focus();
  }, [items.length]);

  return (
    <div role="group" aria-label={field.name}>
      <BlockStack gap="200">
        {labelHidden ? null : <Text as="p" fontWeight="medium">{field.name}</Text>}
        <div ref={rows} style={{ display: 'grid', gap: 8 }}>
          {items.map((item, at) => {
            const name = t('customField.list.item', { name: field.name, position: at + 1 });
            return (
              // A row is its place: two may hold the same value, and none has a name of its own.
              <InlineStack key={at} gap="200" blockAlign="center">
                <div style={GROWS}>
                  <ValueInput
                    kind={itemKind(field.type)}
                    label={name}
                    labelHidden
                    value={item}
                    rules={field.rules}
                    disabled={disabled}
                    onChange={(next) => onChange(items.map((held, place) => (place === at ? (next ?? '') : held)))}
                  />
                </div>
                <ItemButtons name={name} at={at} items={items} disabled={disabled} onChange={onChange} />
              </InlineStack>
            );
          })}
        </div>
        <div>
          <Button
            size="slim"
            disabled={disabled || items.length >= max}
            accessibilityLabel={t('kit.about', { name: field.name, value: t('customField.list.add') })}
            onClick={() => {
              added.current = true;
              onChange([...items, '']);
            }}
          >
            {t('customField.list.add')}
          </Button>
        </div>
        <Said helpText={helpText} error={error} />
      </BlockStack>
    </div>
  );
}
