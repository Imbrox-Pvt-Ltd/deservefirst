/**
 * Web · lib/declared-words.ts
 * Words that arrive in English with the data, in the reader's language.
 *
 * A module's manifest and the API's policy list describe themselves in one
 * language. Each has a stable id, so the catalogue is asked by that id, and a
 * module it has never heard of still shows the words it came with.
 * Layer: web/lib.
 */

import type { SettingDto } from './types';

type Translate = (key: string, params?: Readonly<Record<string, string | number>>) => string;

export function wordsFor(t: Translate, key: string, declared: string): string {
  const words = t(key);
  return words === key ? declared : words;
}

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-');

export const settingGroup = (t: Translate, group: string): string =>
  wordsFor(t, `settings.group.${slug(group)}`, group);

export function settingWords(t: Translate, field: SettingDto) {
  const key = `settings.field.${field.key}`;
  return {
    label: wordsFor(t, `${key}.label`, field.label),
    help: field.description ? wordsFor(t, `${key}.help`, field.description) : undefined,
    options: field.options?.map((option) => ({
      value: option.value,
      label: wordsFor(t, `${key}.${option.value}`, option.label),
    })),
  };
}

export const policyWords = (
  t: Translate,
  policy: { readonly policyType: string; readonly title: string; readonly purpose: string },
) => ({
  title: wordsFor(t, `policy.${policy.policyType}.title`, policy.title),
  purpose: wordsFor(t, `policy.${policy.policyType}.purpose`, policy.purpose),
});

/** What a create form says about one of its fields, or nothing it never said. */
export const createWords = (t: Translate, kind: string, part: string, declared?: string) =>
  declared === undefined ? undefined : wordsFor(t, `createForm.${kind}.${part}`, declared);

/** A permission by its key. A module nobody translated keeps its own label. */
export const permissionLabel = (
  t: Translate,
  permission: { readonly key: string; readonly label: string },
): string => wordsFor(t, `permission.${permission.key}`, permission.label);

/** What an app may reach, by the key it asks for. */
export const scopeWords = (
  t: Translate,
  scope: { readonly key: string; readonly label: string; readonly description: string },
) => ({
  label: wordsFor(t, `appScope.${scope.key}.label`, scope.label),
  description: wordsFor(t, `appScope.${scope.key}.description`, scope.description),
});

type Values = Readonly<Record<string, string | number>>;

/** A refusal's values. A permission travels as its key; its name is what a person knows. */
export const namedValues = (t: Translate, values: Values = {}): Values =>
  typeof values.permission === 'string'
    ? { ...values, permission: permissionLabel(t, { key: values.permission, label: values.permission }) }
    : values;

/** Built-in roles are ours to name. One an organisation wrote keeps its name. */
export const roleName = (
  t: Translate,
  role: { readonly name: string; readonly system: boolean },
): string => (role.system ? wordsFor(t, `role.system.${slug(role.name)}`, role.name) : role.name);

/** What a role is for. What we wrote for our own is translated, like its name. */
export const roleHelp = (
  t: Translate,
  role: { readonly name: string; readonly system: boolean; readonly description: string | null },
): string | null =>
  role.system ? wordsFor(t, `role.system.${slug(role.name)}.help`, role.description ?? '') : role.description;
