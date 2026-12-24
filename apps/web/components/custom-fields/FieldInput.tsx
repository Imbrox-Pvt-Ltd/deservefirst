'use client';

/**
 * Web · components/custom-fields/FieldInput.tsx
 * One of the store's own fields, drawn as what it holds.
 *
 * Every field says what its rules ask, and a private one says so, because the
 * same form holds both and the difference is not visible any other way.
 * Layer: web.
 */

import { isListKind, pointsAt, type CustomFieldDefinition, type FieldRules } from '@deservefirst/contracts';
import { useTranslate } from '@deservefirst/ui';

import type { EntryChoice, FileChoice } from '../../lib/custom-field-form';
import { useRuleHints } from './field-parts';
import { ListInput } from './ListInput';
import { ReferenceInput } from './ReferenceInput';
import { ValueInput } from './ValueInput';

export interface FieldInputProps {
  readonly handle: string;
  /** A post's own field, or one of an entry's, which has no switch of its own. */
  readonly field: Pick<CustomFieldDefinition, 'name' | 'type' | 'description' | 'contentTypeId'> & {
    readonly onStorefront?: boolean;
    readonly rules?: FieldRules;
  };
  readonly value: unknown;
  /** Its name stands beside it already, so here it is only heard. */
  readonly labelHidden?: boolean;
  /** Names for what it can point at: entries, pages, posts and blogs together. */
  readonly entries: ReadonlyMap<string, EntryChoice>;
  readonly files: ReadonlyMap<string, FileChoice>;
  readonly disabled: boolean;
  readonly error?: string;
  onChange(value: unknown): void;
  /** Something was picked, so it can be named from now on. */
  onPicked(picked: { readonly entry?: EntryChoice; readonly file?: FileChoice }): void;
}

export function FieldInput(props: FieldInputProps) {
  const { field, value, disabled, error, onChange } = props;
  const t = useTranslate();
  const hints = useRuleHints();
  const seen = field.onStorefront === false ? t('customField.seen.private') : null;
  const helpText = [field.description, hints(field.type, field.rules), seen].filter(Boolean).join(' ');

  if (pointsAt(field.type) !== null) return <ReferenceInput {...props} helpText={helpText} />;
  if (isListKind(field.type)) return <ListInput {...props} helpText={helpText} />;
  return (
    <ValueInput
      kind={field.type}
      label={field.name}
      labelHidden={props.labelHidden}
      value={value}
      rules={field.rules}
      disabled={disabled}
      error={error}
      helpText={helpText}
      onChange={onChange}
    />
  );
}
