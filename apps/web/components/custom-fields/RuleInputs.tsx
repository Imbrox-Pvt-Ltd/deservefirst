'use client';

/**
 * Web · components/custom-fields/RuleInputs.tsx
 * The rules a kind of field can have, each with the control that fits it.
 *
 * Held as they were typed; the API reads them, and says beside each what is
 * wrong with it. Lists of words are one to a line, because a choice may hold a
 * comma.
 * Layer: web.
 */

import {
  FIELD_RULE_LIMITS, FILE_KINDS, REFERENCE_KINDS, instantFromStoreTime, itemKind, rulesFor, storeTimeFrom,
  type FieldRuleName, type FieldRules,
} from '@deservefirst/contracts';
import { BlockStack, Checkbox, InlineStack, Text, TextField, useTranslate } from '@deservefirst/ui';

import { useStoreClock } from '../StoreTime';

export type RuleForm = Readonly<Partial<Record<FieldRuleName, unknown>>>;

export const ruleForm = (rules: FieldRules | undefined): RuleForm => ({ ...rules });

export function RuleInputs({
  type, value, contentTypes, disabled, choicesFixed = false, onChange, errorFor,
}: {
  readonly type: string;
  readonly value: RuleForm;
  readonly contentTypes: readonly { readonly id: string; readonly name: string }[];
  readonly disabled: boolean;
  /** Choices that published content was made from, for somebody who may not publish. */
  readonly choicesFixed?: boolean;
  onChange(value: RuleForm): void;
  errorFor(rule: FieldRuleName): string | undefined;
}) {
  const t = useTranslate();
  const { timeZone } = useStoreClock();
  const kind = itemKind(type);
  const taken = (name: FieldRuleName): readonly string[] => (Array.isArray(value[name]) ? (value[name] as readonly unknown[]).map(String) : []);
  const set = (name: FieldRuleName, next: unknown) => {
    const { [name]: _before, ...rest } = value;
    const empty = next === '' || (Array.isArray(next) && next.length === 0);
    onChange(empty ? rest : { ...rest, [name]: next });
  };

  const say = (rule: string, more = '', params?: Readonly<Record<string, number>>) => t(`fieldRule.${rule}${more}`, params);

  const line = (name: FieldRuleName) => {
    const text = value[name] === undefined ? '' : String(value[name]);
    const dated = name === 'min' || name === 'max' ? kind : '';
    const words = dated === 'date' || dated === 'date_time' ? `.date` : dated === 'rating' ? '.rating' : '';
    const common = {
      label: t(`fieldRule.${name}${words}`), autoComplete: 'off', disabled, error: errorFor(name),
      helpText: name === 'pattern' ? t('fieldRule.pattern.help') : undefined,
    };
    if (name === 'pattern') {
      return <TextField {...common} monospaced maxLength={FIELD_RULE_LIMITS.pattern} value={text} onChange={(next) => set(name, next)} />;
    }
    if (dated === 'date_time') {
      return (
        <TextField
          {...common}
          type="datetime-local"
          value={storeTimeFrom(text, timeZone)}
          onChange={(local) => set(name, local === '' ? '' : (instantFromStoreTime(local, timeZone) ?? text))}
        />
      );
    }
    return <TextField {...common} type={dated === 'date' ? 'date' : 'number'} value={text} onChange={(next) => set(name, next)} />;
  };

  const lines = (rule: 'choices' | 'hosts') => (
    <TextField
      label={say(rule)}
      helpText={say(rule, '.help', { max: FIELD_RULE_LIMITS[rule] })}
      value={taken(rule).join('\n')}
      multiline={4}
      autoComplete="off"
      disabled={disabled || (rule === 'choices' && choicesFixed)}
      error={errorFor(rule)}
      onChange={(next) => set(rule, next === '' ? [] : next.split('\n'))}
    />
  );

  const boxes = (rule: 'fileKinds' | 'kinds' | 'contentTypeIds', options: readonly { readonly value: string; readonly label: string }[]) => {
    const held = taken(rule);
    return (
      <div role="group" aria-label={say(rule)}>
        <BlockStack gap="100">
          <Text as="p">{say(rule)}</Text>
          <Text as="p" tone="subdued" variant="bodySm">{t('fieldRule.anyHelp')}</Text>
          {options.map((option) => (
            <Checkbox
              key={option.value}
              label={option.label}
              checked={held.includes(option.value)}
              disabled={disabled}
              onChange={(on) => set(rule, on ? [...held, option.value] : held.filter((one) => one !== option.value))}
            />
          ))}
          <div role="alert">
            {errorFor(rule) ? <Text as="p" tone="critical" variant="bodySm">{errorFor(rule)}</Text> : null}
          </div>
        </BlockStack>
      </div>
    );
  };

  const names = rulesFor(type);
  // Entry types matter only while entries may be chosen, file kinds only while files may.
  const kinds = taken('kinds');
  const asks = (name: FieldRuleName) =>
    kind !== 'mixed_reference' || kinds.length === 0 ||
    (name === 'contentTypeIds' ? kinds.includes('entry') : name === 'fileKinds' ? kinds.includes('file') : true);
  const pairs = [['min', 'max'], ['minLength', 'maxLength'], ['listMin', 'listMax']] as const;

  return (
    <BlockStack gap="300">
      {pairs.map(([low, high]) =>
        names.includes(low) ? (
          <InlineStack key={low} gap="300" blockAlign="start">
            {line(low)}
            {line(high)}
          </InlineStack>
        ) : null,
      )}
      {names.includes('precision') ? line('precision') : null}
      {names.includes('pattern') ? line('pattern') : null}
      {names.includes('choices') ? lines('choices') : null}
      {names.includes('hosts') ? lines('hosts') : null}
      {names.includes('kinds') ? boxes('kinds', REFERENCE_KINDS.map((one) => ({ value: one, label: t(`fieldRule.kinds.${one}`) }))) : null}
      {names.includes('contentTypeIds') && asks('contentTypeIds') && contentTypes.length > 0
        ? boxes('contentTypeIds', contentTypes.map(({ id, name }) => ({ value: id, label: name })))
        : null}
      {names.includes('fileKinds') && asks('fileKinds')
        ? boxes('fileKinds', FILE_KINDS.map((one) => ({ value: one, label: t(`fieldRule.fileKinds.${one}`) })))
        : null}
    </BlockStack>
  );
}
