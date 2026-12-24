'use client';

/**
 * Web · components/content-types/TypeFields.tsx
 * The fields of a content type: one line each, in the order entries show them.
 *
 * The same card on a new type and on one that exists, so that the second time
 * holds nothing to learn.
 * Layer: web.
 */

import { useState, type ReactNode } from 'react';

import type { FieldRuleName } from '@deservefirst/contracts';
import { BlockStack, Box, Button, Card, Text, useTranslate } from '@deservefirst/ui';

import type { FieldRow } from '../../lib/content-type-form';
import type { MetaobjectFieldDto } from '../../lib/types';
import { TypeFieldRow } from './TypeFieldRow';

export function TypeFields({
  rows, locked = false, held = false, isShown = () => false, disabled, contentTypes, children, onAdd, onChange, onMove, onRemove, errorFor,
}: {
  readonly rows: readonly FieldRow[];
  readonly locked?: boolean;
  readonly held?: boolean;
  /** Whether a row is part of the type now. */
  isShown?(row: FieldRow): boolean;
  readonly disabled: boolean;
  readonly contentTypes: readonly { readonly id: string; readonly name: string }[];
  /** Said above the fields, such as one that was just taken away. */
  readonly children?: ReactNode;
  onAdd(): void;
  onChange(row: string, patch: Partial<MetaobjectFieldDto>): void;
  onMove(from: number, to: number): void;
  onRemove(row: string): void;
  errorFor(key: string, rule: FieldRuleName): string | undefined;
}) {
  const t = useTranslate();
  const [drag, setDrag] = useState<{ readonly from: number; readonly to: number } | null>(null);
  const dropAt = (at: number) => (drag && drag.to === at && drag.to !== drag.from ? (drag.to < drag.from ? 'above' : 'below') : null);
  return (
    <Card padding="0">
      <Box padding="400" borderBlockEndWidth="025" borderColor="border">
        <BlockStack gap="50">
          <Text as="h2" variant="headingSm">{t('metaobject.fields')}</Text>
          <Text as="p" tone="subdued" variant="bodySm">{t('contentType.fields.help')}</Text>
        </BlockStack>
      </Box>
      {children}
      <div data-order>
        {rows.map((one, at) => (
          <TypeFieldRow
            key={one.row}
            field={one.field}
            saved={one.saved}
            locked={locked}
            held={held}
            shown={isShown(one)}
            repeated={rows.some(({ row, field }) => row !== one.row && field.key === one.field.key)}
            disabled={disabled}
            at={at}
            count={rows.length}
            drop={dropAt(at)}
            contentTypes={contentTypes}
            onChange={(patch) => onChange(one.row, patch)}
            onMove={(to) => onMove(at, to)}
            onOver={(to) => setDrag(to === null ? null : { from: at, to })}
            onRemove={() => onRemove(one.row)}
            errorFor={(rule) => errorFor(one.field.key, rule)}
          />
        ))}
      </div>
      <Box padding="300">
        <Button disabled={disabled} onClick={onAdd}>{t('metaobject.field.add')}</Button>
      </Box>
    </Card>
  );
}
