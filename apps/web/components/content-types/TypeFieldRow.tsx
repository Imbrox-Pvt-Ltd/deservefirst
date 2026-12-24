'use client';

/**
 * Web · components/content-types/TypeFieldRow.tsx
 * One field of a content type, on one line: what it is called, what it holds,
 * and whether an entry needs it.
 *
 * Its key, its note and its rules are behind a button, because a type may have
 * forty fields and most need none. A refusal about one of them opens it.
 * Layer: web.
 */

import { useState } from 'react';

import {
  CUSTOM_FIELD_LIMITS, FIELD_IDENTIFIER, canBeUnique, canFilterBy, holdsEntries, type FieldRuleName, type FieldRules,
} from '@deservefirst/contracts';
import { BlockStack, Box, Button, Checkbox, Select, TextField, useTranslate } from '@deservefirst/ui';

import type { MetaobjectFieldDto } from '../../lib/types';
import { KindSelect } from '../custom-fields/KindSelect';
import { OrderHandle } from '../custom-fields/OrderHandle';
import { RuleInputs } from '../custom-fields/RuleInputs';

export interface TypeFieldRowProps {
  readonly field: MetaobjectFieldDto;
  /** Whether it is stored already, so its key is fixed. */
  readonly saved: boolean;
  /** Whether entries exist, so its kind is fixed too. */
  readonly locked: boolean;
  /** Whether what readers see of the type is not this person's to change. */
  readonly held?: boolean;
  /** Whether it is part of the type now, so readers have it. One just put back is not. */
  readonly shown?: boolean;
  /** Whether another field has the same key. */
  readonly repeated?: boolean;
  readonly disabled: boolean;
  readonly at: number;
  readonly count: number;
  /** Where the row that is being dragged would land beside this one. */
  readonly drop?: 'above' | 'below' | null;
  readonly contentTypes: readonly { readonly id: string; readonly name: string }[];
  onChange(patch: Partial<MetaobjectFieldDto>): void;
  onMove(to: number): void;
  onOver(to: number | null): void;
  onRemove(): void;
  errorFor(rule: FieldRuleName): string | undefined;
}

export function TypeFieldRow({
  field, saved, locked, held = false, shown = false, repeated = false, disabled, at, count, drop = null, contentTypes,
  onChange, onMove, onOver, onRemove, errorFor,
}: TypeFieldRowProps) {
  const t = useTranslate();
  const [asked, setAsked] = useState(false);
  const { name } = field;
  const keyIsWrong = !saved && field.key !== '' && (repeated || !FIELD_IDENTIFIER.test(field.key));
  const open = asked || keyIsWrong || Object.keys(field.rules ?? {}).some((rule) => errorFor(rule as FieldRuleName));
  const fixed = disabled || (held && shown);
  const about = (words: string) => t('kit.about', { name, value: words });

  return (
    <div data-order-row style={{ position: 'relative' }}>
      {drop ? <span aria-hidden className={`df-menutree__drop df-menutree__drop--${drop}`} style={{ insetInlineStart: 0 }} /> : null}
      <Box padding="300" borderWidth={0} borderBlockEndWidth="025" borderColor="border">
        <BlockStack gap="300">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-start' }}>
            <OrderHandle name={name} at={at} count={count} disabled={disabled} onMove={onMove} onOver={onOver} />
            <div style={{ flex: '1 1 180px', minWidth: 0 }}>
              <TextField
                label={t('metaobject.field.name')}
                labelHidden
                placeholder={t('metaobject.field.name')}
                value={name}
                autoComplete="off"
                disabled={fixed}
                onChange={(value) => onChange({ name: value })}
              />
            </div>
            <KindSelect
              label={t('metaobjects.column.type')}
              name={name}
              value={field.type}
              // Another kind rewrites what every entry holds, one put back included.
              disabled={disabled || (held && saved)}
              // Rules belong to a kind, so they go with it.
              onChange={(type) => onChange({ type, rules: undefined, filterable: undefined, uniqueValues: undefined })}
            />
            {holdsEntries(field.type) ? (
              <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                <Select
                  label={about(t('customField.contentType'))}
                  labelHidden
                  options={[
                    ...(field.contentTypeId ? [] : [{ value: '', label: t('customField.contentType.choose') }]),
                    ...contentTypes.map(({ id, name: label }) => ({ value: id, label })),
                  ]}
                  value={field.contentTypeId ?? ''}
                  disabled={disabled || (locked && saved && Boolean(field.contentTypeId))}
                  onChange={(contentTypeId) => onChange({ contentTypeId })}
                />
              </div>
            ) : null}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              <span title={t('metaobject.field.required')}>
                <Button
                  pressed={field.required}
                  disabled={disabled || (locked && !saved)}
                  accessibilityLabel={about(t('metaobject.field.required'))}
                  onClick={() => onChange({ required: !field.required })}
                >
                  *
                </Button>
              </span>
              <Button icon="edit" variant="tertiary" accessibilityLabel={about(t('contentType.field.rules'))} pressed={open} onClick={() => setAsked(!open)} />
              <Button icon="delete" variant="tertiary" disabled={fixed || count < 2} accessibilityLabel={t('customField.entry.remove', { name })} onClick={onRemove} />
            </div>
          </div>

          {open ? (
            <BlockStack gap="300">
              <TextField
                label={t('metaobject.field.key')}
                value={field.key}
                autoComplete="off"
                // Renaming the key of a saved field orphans every value stored under the old one.
                disabled={disabled || saved}
                onChange={(key) => onChange({ key })}
                helpText={saved ? t('metaobject.field.key.fixed') : t('metaobject.field.key.shape')}
              />
              <TextField
                label={t('customField.description')}
                value={field.description ?? ''}
                maxLength={CUSTOM_FIELD_LIMITS.description}
                multiline={2}
                autoComplete="off"
                disabled={disabled}
                onChange={(description) => onChange({ description: description || null })}
                helpText={t('customField.description.help')}
              />
              <RuleInputs
                type={field.type}
                value={field.rules ?? {}}
                contentTypes={contentTypes}
                disabled={disabled}
                // Held as typed until the API has read them.
                onChange={(rules) => onChange({ rules: Object.keys(rules).length > 0 ? (rules as FieldRules) : undefined })}
                errorFor={errorFor}
              />
              {canFilterBy(field.type) ? (
                <Checkbox
                  label={t('customField.filterable')}
                  helpText={t('customField.filterable.help')}
                  checked={field.filterable === true}
                  disabled={disabled}
                  onChange={(on) => onChange({ filterable: on || undefined })}
                />
              ) : null}
              {canBeUnique(field.type) ? (
                <Checkbox
                  label={t('customField.uniqueValues')}
                  helpText={t('customField.uniqueValues.help')}
                  checked={field.uniqueValues === true}
                  disabled={disabled}
                  onChange={(on) => onChange({ uniqueValues: on || undefined })}
                />
              ) : null}
            </BlockStack>
          ) : null}
        </BlockStack>
      </Box>
    </div>
  );
}
