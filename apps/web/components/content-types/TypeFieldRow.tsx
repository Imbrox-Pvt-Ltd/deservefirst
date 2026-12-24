'use client';

/**
 * Web · components/content-types/TypeFieldRow.tsx
 * One field of a content type: what it is called, what it holds, its rules.
 *
 * The rules are behind a button, because a type may have forty fields and most
 * need none. A refusal about a rule opens them.
 * Layer: web.
 */

import { useState } from 'react';

import {
  CUSTOM_FIELD_LIMITS, CUSTOM_FIELD_TYPES, canBeUnique, canFilterBy, holdsEntries, type CustomFieldType, type FieldRuleName, type FieldRules,
} from '@deservefirst/contracts';
import { BlockStack, Box, Button, Checkbox, InlineStack, Select, TextField, useTranslate } from '@deservefirst/ui';

import type { MetaobjectFieldDto } from '../../lib/types';
import { RuleInputs } from '../custom-fields/RuleInputs';

export function TypeFieldRow({
  field, saved, locked, held = false, shown = false, disabled, first, last, contentTypes, onChange, onMove, onRemove, errorFor,
}: {
  readonly field: MetaobjectFieldDto;
  /** Whether it is stored already, so its key is fixed. */
  readonly saved: boolean;
  /** Whether entries exist, so its kind is fixed too. */
  readonly locked: boolean;
  /** Whether what readers see of the type is not this person's to change. */
  readonly held?: boolean;
  /** Whether it is part of the type now, so readers have it. One just put back is not. */
  readonly shown?: boolean;
  readonly disabled: boolean;
  readonly first: boolean;
  readonly last: boolean;
  readonly contentTypes: readonly { readonly id: string; readonly name: string }[];
  onChange(patch: Partial<MetaobjectFieldDto>): void;
  onMove(by: -1 | 1): void;
  onRemove(): void;
  errorFor(rule: FieldRuleName): string | undefined;
}) {
  const t = useTranslate();
  const [asked, setAsked] = useState(false);
  const open = asked || Object.keys(field.rules ?? {}).some((rule) => errorFor(rule as FieldRuleName));
  const { name } = field;
  const fixed = disabled || (held && shown);

  return (
    <Box padding="400" borderBlockEndWidth="025" borderColor="border">
      <BlockStack gap="300">
        <InlineStack gap="300" blockAlign="start">
          <Box minWidth="240px">
            <TextField label={t('metaobject.field.name')} value={name} autoComplete="off" disabled={fixed} onChange={(value) => onChange({ name: value })} />
          </Box>
          <Box minWidth="200px">
            <TextField
              label={t('metaobject.field.key')}
              value={field.key}
              autoComplete="off"
              // Renaming the key of a saved field orphans every value stored under the old one.
              disabled={disabled || saved}
              onChange={(value) => onChange({ key: value })}
              // The shape a key takes, not a sentence: it reads the same in every language.
              helpText={saved ? t('metaobject.field.key.fixed') : 'lower_snake_case'}
            />
          </Box>
          <Box minWidth="220px">
            <Select
              label={t('metaobjects.column.type')}
              options={CUSTOM_FIELD_TYPES.map((value) => ({ label: t(`metaobject.fieldType.${value}`), value }))}
              value={field.type}
              // Another kind rewrites what every entry holds, one put back included.
              disabled={disabled || (held && saved)}
              // Rules belong to a kind, so they go with it.
              onChange={(value) => onChange({ type: value as CustomFieldType, rules: undefined, filterable: undefined, uniqueValues: undefined })}
            />
          </Box>
          {holdsEntries(field.type) ? (
            <Box minWidth="220px">
              <Select
                label={t('customField.contentType')}
                options={[
                  ...(field.contentTypeId ? [] : [{ value: '', label: t('customField.contentType.choose') }]),
                  ...contentTypes.map(({ id, name: label }) => ({ value: id, label })),
                ]}
                value={field.contentTypeId ?? ''}
                disabled={disabled || (locked && saved && Boolean(field.contentTypeId))}
                onChange={(contentTypeId) => onChange({ contentTypeId })}
              />
            </Box>
          ) : null}
        </InlineStack>

        <Checkbox
          label={t('metaobject.field.required')}
          checked={field.required}
          disabled={disabled || (locked && !saved)}
          onChange={(required) => onChange({ required })}
        />

        <InlineStack gap="200">
          <Button size="slim" accessibilityLabel={`${name}: ${t('contentType.field.rules')}`} pressed={open} onClick={() => setAsked(!open)}>
            {t('contentType.field.rules')}
          </Button>
          <Button size="slim" disabled={disabled || first} accessibilityLabel={t('customField.entry.up', { name })} onClick={() => onMove(-1)}>↑</Button>
          <Button size="slim" disabled={disabled || last} accessibilityLabel={t('customField.entry.down', { name })} onClick={() => onMove(1)}>↓</Button>
          <Button size="slim" disabled={fixed || (first && last)} accessibilityLabel={t('customField.entry.remove', { name })} onClick={onRemove}>
            {t('contentType.field.remove')}
          </Button>
        </InlineStack>

        {open ? (
          <BlockStack gap="300">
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
  );
}
