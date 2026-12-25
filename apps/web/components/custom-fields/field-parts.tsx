'use client';

/**
 * Web · components/custom-fields/field-parts.tsx
 * What several kinds of field input share: moving and removing one of a list,
 * help and refusal, and a field's rules in words.
 * Layer: web.
 */

import type { FieldRuleName, FieldRules, ReferenceKind } from '@deservefirst/contracts';
import { Badge, Button, Text, useTranslate } from '@deservefirst/ui';

import type { EntryChoice } from '../../lib/custom-field-form';
import { useCalendarDate, useStoreTime } from '../StoreTime';

/** Takes the room there is beside buttons, and a row of its own where there is none. */
export const GROWS = { flex: '1 1 200px', minWidth: 0 } as const;

/** Up, down and remove, for one of several. */
export function ItemButtons({
  name, at, items, disabled, onChange,
}: {
  readonly name: string;
  readonly at: number;
  readonly items: readonly unknown[];
  readonly disabled: boolean;
  onChange(items: readonly unknown[]): void;
}) {
  const t = useTranslate();
  const move = (to: number) => {
    const next = [...items];
    next.splice(to, 0, ...next.splice(at, 1));
    onChange(next);
  };
  return (
    <>
      <Button size="slim" disabled={disabled || at === 0} accessibilityLabel={t('customField.entry.up', { name })} onClick={() => move(at - 1)}>
        ↑
      </Button>
      <Button size="slim" disabled={disabled || at === items.length - 1} accessibilityLabel={t('customField.entry.down', { name })} onClick={() => move(at + 1)}>
        ↓
      </Button>
      <Button size="slim" disabled={disabled} accessibilityLabel={t('customField.entry.remove', { name })} onClick={() => onChange(items.filter((_, place) => place !== at))}>
        {t('customField.remove')}
      </Button>
    </>
  );
}

/** Said of what readers do not see, in the word its own list uses: a page or a post is hidden, an entry a draft. */
export function NotShown({ kind, status }: { readonly kind: ReferenceKind; readonly status?: EntryChoice['status'] }) {
  const t = useTranslate();
  if (status !== 'draft') return null;
  return <Badge tone="info">{t(kind === 'entry' ? 'metaobject.status.draft' : `${kind === 'page' ? 'page' : 'articles'}.visibility.hidden`)}</Badge>;
}

/** Help and refusal for a control that is several buttons rather than one input. */
export function Said({ helpText, error }: { readonly helpText: string; readonly error?: string }) {
  return (
    <>
      <Text as="p" tone="subdued" variant="bodySm">{helpText}</Text>
      <div role="alert">
        {error ? <Text as="p" tone="critical" variant="bodySm">{error}</Text> : null}
      </div>
    </>
  );
}

/** What a value has to be, said before somebody breaks it. */
export function useRuleHints(): (type: string, rules: FieldRules | undefined) => string {
  const t = useTranslate();
  const day = useCalendarDate();
  const moment = useStoreTime();
  return (type, rules = {}) => {
    const said = (value: unknown) =>
      type.endsWith('date_time') ? moment(String(value), { withTime: true }) : type.endsWith('date') ? day(String(value)) : String(value);
    const hint = (name: FieldRuleName): string => {
      const value = rules[name];
      if (value === undefined || (Array.isArray(value) && value.length === 0)) return '';
      if (name === 'fileKinds' || name === 'kinds') {
        const words = (value as readonly string[]).map((one) => t(`fieldRule.${name}.${one}`)).join(', ');
        return t(`fieldRule.hint.${name}`, { value: words });
      }
      // Choices are the control itself, and content types are what its picker offers.
      if (name === 'choices' || name === 'contentTypeIds') return '';
      if (Array.isArray(value)) return t(`fieldRule.hint.${name}`, { value: value.join(', ') });
      const dated = (name === 'min' || name === 'max') && /date(_time)?$/.test(type);
      return t(`fieldRule.hint.${name}${dated ? '.date' : ''}`, { value: said(value) });
    };
    const names: readonly FieldRuleName[] = [
      'min', 'max', 'minLength', 'maxLength', 'pattern', 'precision', 'hosts', 'fileKinds', 'kinds', 'listMin', 'listMax',
    ];
    const scale = type.endsWith('rating') && rules.min === undefined && rules.max === undefined
      ? t('fieldRule.hint.rating', { min: 1, max: 5 })
      : '';
    return [scale, ...names.map(hint)].filter(Boolean).join(' ');
  };
}
