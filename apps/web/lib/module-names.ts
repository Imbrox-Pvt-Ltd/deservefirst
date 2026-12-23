/**
 * Web · lib/module-names.ts
 * What an operator calls each module, in their language.
 *
 * A manifest carries one English label, and the API answers with it. The words
 * are looked up here by id instead, so a module gets a French name without its
 * manifest changing. One the catalogue does not know keeps its own label.
 * Layer: web/lib.
 */

import type { Translator } from '@deservefirst/ui';

const slug = (id: string) => id.replace(/-([a-z0-9])/g, (_, char: string) => char.toUpperCase());

export function inOperatorsWords<
  T extends { readonly moduleId: string; readonly label: string; readonly description?: string | null },
>(modules: readonly T[], t: Translator): readonly T[] {
  const said = (key: string, own: string) => {
    const words = t(key);
    return words === key ? own : words;
  };
  return modules.map((module) => ({
    ...module,
    label: said(`platform.moduleName.${slug(module.moduleId)}`, module.label),
    ...(module.description
      ? { description: said(`platform.moduleAbout.${slug(module.moduleId)}`, module.description) }
      : {}),
  }));
}
