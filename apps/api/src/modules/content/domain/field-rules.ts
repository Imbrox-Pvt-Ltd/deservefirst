/**
 * Content · domain/field-rules.ts
 * A field's rules: whether they make sense when they are saved, and whether a
 * value keeps to them.
 *
 * A rule is refused where it is written, never found out about by somebody
 * filling in a form. One that does not belong to the field's kind is refused
 * too, because a rule nothing applies is a promise nothing keeps.
 * Layer: domain (pure).
 */

import {
  CUSTOM_FIELD_LIMITS, FIELD_RULE_LIMITS, FILE_KINDS, REFERENCE_KINDS, isListKind, itemKind, rulesFor,
  type CustomFieldType, type FieldRuleName, type FieldRules,
} from '@deservefirst/contracts';

import { PATTERN_LIMITS, patternProblem, patternTime, tryPattern, type PatternTime } from '../../../core/entity-toolkit';
import { ContentInvariantError, type ContentRefusal } from './content';
import { valueRefusal, type ValueTarget } from './value-refusal';
import { calendarDate, instantOf } from './field-dates';

const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** `at` is the field the rules are on, as a form finds it: `rules`, or `fields.photo.rules`. */
type Refuse = (rule: FieldRuleName, reason: ContentRefusal, params?: Readonly<Record<string, string | number>>) => ContentInvariantError;

const refuseAt = (at: string, field: string): Refuse => (rule, reason, params = {}) =>
  new ContentInvariantError(`${at}.${rule}`, `the rule "${rule}" cannot be used on "${field}"`, reason, { field, ...params });

const isEmpty = (value: unknown): boolean =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

function whole(value: unknown, rule: FieldRuleName, refuse: Refuse, min: number, max: number): number {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isInteger(number) || number < min || number > max) {
    throw refuse(rule, 'fieldRule.error.whole', { min, max });
  }
  return number;
}

function texts(value: unknown, rule: FieldRuleName, refuse: Refuse, max: number): readonly string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' && typeof item !== 'number')) {
    throw refuse(rule, 'fieldRule.error.list');
  }
  const list = [...new Set(value.map((item) => String(item).trim()).filter((item) => item !== ''))];
  if (list.length > max) throw refuse(rule, 'fieldRule.error.tooMany', { max });
  return list;
}

function oneOf<T extends string>(value: unknown, known: readonly T[], rule: FieldRuleName, refuse: Refuse): readonly T[] {
  const list = texts(value, rule, refuse, known.length);
  if (list.some((item) => !(known as readonly string[]).includes(item))) throw refuse(rule, 'fieldRule.error.list');
  return list as readonly T[];
}

/** An end of a range, in the form values of that kind are stored in. */
function end(kind: string, value: unknown, rule: 'min' | 'max', refuse: Refuse): number | string {
  if (kind === 'date' || kind === 'date_time') {
    const text = typeof value !== 'string' ? null : kind === 'date' ? calendarDate(value) : instantOf(value);
    if (text === null) throw refuse(rule, 'fieldRule.error.date');
    return text;
  }
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isFinite(number) || Math.abs(number) > Number.MAX_SAFE_INTEGER) {
    throw refuse(rule, 'fieldRule.error.number');
  }
  if (kind === 'integer' && !Number.isInteger(number)) throw refuse(rule, 'fieldRule.error.number');
  return number;
}

const CHOICE_LONGEST = FIELD_RULE_LIMITS.choice;

/** The rules as they will be stored: only what was filled in, each checked, or a refusal. */
export function fieldRulesFrom(
  sent: unknown,
  field: { readonly name: string; readonly type: CustomFieldType },
  at: string,
  time: PatternTime = patternTime(),
): FieldRules {
  if (isEmpty(sent)) return {};
  const refuse = refuseAt(at, field.name);
  if (typeof sent !== 'object' || Array.isArray(sent)) {
    throw new ContentInvariantError(at, 'must be the rules by name', 'fieldRule.error.unknown', { field: field.name, rule: '' });
  }
  const kind = itemKind(field.type);
  const allowed = rulesFor(field.type);
  const rules: Record<string, unknown> = {};

  for (const [name, value] of Object.entries(sent as Record<string, unknown>)) {
    if (isEmpty(value)) continue;
    const rule = allowed.find((known) => known === name);
    if (!rule) {
      throw new ContentInvariantError(`${at}.${name}`, `"${name}" is not a rule for this kind of field`, 'fieldRule.error.unknown', { field: field.name, rule: name });
    }
    switch (rule) {
      case 'min':
      case 'max':
        rules[rule] = end(kind, value, rule, refuse);
        break;
      case 'minLength':
      case 'maxLength':
        rules[rule] = whole(value, rule, refuse, 1, CUSTOM_FIELD_LIMITS.value);
        break;
      case 'listMin':
      case 'listMax':
        rules[rule] = whole(value, rule, refuse, 1, CUSTOM_FIELD_LIMITS.list);
        break;
      case 'precision':
        rules[rule] = whole(value, rule, refuse, 0, FIELD_RULE_LIMITS.precision);
        break;
      case 'pattern': {
        if (typeof value !== 'string') throw refuse(rule, 'fieldRule.error.pattern.unsupported');
        const problem = patternProblem(value, time);
        if (problem) throw refuse(rule, `fieldRule.error.pattern.${problem}`, { max: PATTERN_LIMITS.length });
        rules[rule] = value;
        break;
      }
      case 'choices': {
        const choices = texts(value, rule, refuse, FIELD_RULE_LIMITS.choices);
        if (choices.some((choice) => choice.length > CHOICE_LONGEST || /[\r\n]/.test(choice))) {
          throw refuse(rule, 'fieldRule.error.choice', { max: CHOICE_LONGEST });
        }
        if (kind !== 'single_line_text' && choices.some((choice) => !/^-?\d{1,15}(\.\d{1,15})?$/.test(choice) || (kind === 'integer' && choice.includes('.')))) {
          throw refuse(rule, 'fieldRule.error.number');
        }
        rules[rule] = choices;
        break;
      }
      case 'hosts': {
        const hosts = texts(value, rule, refuse, FIELD_RULE_LIMITS.hosts).map((host) => host.toLowerCase());
        const wrong = hosts.find((host) => host.length > 253 || !HOST.test(host));
        if (wrong !== undefined) throw refuse(rule, 'fieldRule.error.host', { host: wrong.slice(0, 100) });
        rules[rule] = hosts;
        break;
      }
      case 'fileKinds':
        rules[rule] = oneOf(value, FILE_KINDS, rule, refuse);
        break;
      case 'kinds':
        rules[rule] = oneOf(value, REFERENCE_KINDS, rule, refuse);
        break;
      case 'contentTypeIds':
        rules[rule] = texts(value, rule, refuse, FIELD_RULE_LIMITS.contentTypes);
        break;
    }
  }

  const made = rules as FieldRules;
  for (const [low, high] of [['min', 'max'], ['minLength', 'maxLength'], ['listMin', 'listMax']] as const) {
    if (made[low] !== undefined && made[high] !== undefined && made[low]! > made[high]!) {
      throw refuse(high, 'fieldRule.error.order');
    }
  }
  if (kind === 'rating' && (made.min ?? 1) >= (made.max ?? 5)) throw refuse('max', 'fieldRule.error.order');
  return made;
}

/** `example.com` also stands for everything under it. */
const onHost = (url: string, hosts: readonly string[]): boolean => {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return hosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
};

/** Holds one value, already of its kind, to the rules. A list's hold for each of its values. */
export function assertKeepsRules(target: ValueTarget, value: unknown, time: PatternTime): void {
  const { rules } = target;
  if (!rules) return;
  const refuse = (detail: string, reason: ContentRefusal, params: Readonly<Record<string, string | number>> = {}) =>
    valueRefusal(target, detail, reason, params);
  const kind = itemKind(target.type);

  if (typeof value === 'string' && (kind === 'single_line_text' || kind === 'multi_line_text')) {
    if (rules.minLength !== undefined && value.length < rules.minLength) {
      throw refuse(`needs ${rules.minLength} characters or more`, 'fieldRule.value.minLength', { min: rules.minLength });
    }
    if (rules.maxLength !== undefined && value.length > rules.maxLength) {
      throw refuse(`takes ${rules.maxLength} characters or fewer`, 'fieldRule.value.maxLength', { max: rules.maxLength });
    }
    if (rules.pattern !== undefined) {
      const answer = tryPattern(rules.pattern, value, time);
      if (answer === 'differs') throw refuse('does not match its pattern', 'fieldRule.value.pattern', { pattern: rules.pattern });
      if (answer !== 'matches') throw refuse('took too long to check against its pattern', 'fieldRule.value.patternTime', { pattern: rules.pattern });
    }
  }

  if (kind === 'integer' || kind === 'decimal') {
    const number = Number(value);
    if (rules.min !== undefined && number < Number(rules.min)) throw refuse(`must be ${rules.min} or more`, 'fieldRule.value.min', { min: rules.min });
    if (rules.max !== undefined && number > Number(rules.max)) throw refuse(`must be ${rules.max} or less`, 'fieldRule.value.max', { max: rules.max });
    if (rules.precision !== undefined && (String(value).split('.')[1] ?? '').length > rules.precision) {
      throw refuse(`takes ${rules.precision} digits after the point`, 'fieldRule.value.precision', { max: rules.precision });
    }
  }

  if (kind === 'date' || kind === 'date_time') {
    // Both are stored so that their text sorts as their time does.
    if (rules.min !== undefined && String(value) < String(rules.min)) throw refuse(`must be ${rules.min} or later`, `fieldRule.value.${kind}.min`, { min: rules.min });
    if (rules.max !== undefined && String(value) > String(rules.max)) throw refuse(`must be ${rules.max} or earlier`, `fieldRule.value.${kind}.max`, { max: rules.max });
  }

  if (rules.choices?.length) {
    const held = kind === 'single_line_text' ? rules.choices.includes(String(value)) : rules.choices.some((choice) => Number(choice) === Number(value));
    if (!held) throw refuse('must be one of its choices', 'fieldRule.value.choices', { choices: rules.choices.join(', ') });
  }

  if (rules.hosts?.length) {
    const url = kind === 'link' ? (value as { readonly url: string }).url : String(value);
    if (!onHost(url, rules.hosts)) throw refuse('must be on one of its domains', 'fieldRule.value.hosts', { hosts: rules.hosts.join(', ') });
  }

  if (rules.kinds?.length && !rules.kinds.includes((value as { readonly kind: never }).kind)) {
    throw refuse('points at a kind it does not take', 'fieldRule.value.kinds');
  }
}

/** How many a list holds. An empty one is a field left empty, which only `required` refuses. */
export function assertListLength(target: ValueTarget, count: number): void {
  const { listMin, listMax } = target.rules ?? {};
  if (!isListKind(target.type) || count === 0) return;
  if (listMin !== undefined && count < listMin) {
    throw valueRefusal(target, `needs ${listMin} values or more`, 'fieldRule.value.listMin', { min: listMin });
  }
  if (listMax !== undefined && count > listMax) {
    throw valueRefusal(target, `takes ${listMax} values or fewer`, 'fieldRule.value.listMax', { max: listMax });
  }
}
