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

/** What the API answers when a module was turned off and nobody said why. */
const NO_REASON = 'No reason recorded.';

interface NamedModule {
  readonly moduleId: string;
  readonly label: string;
  readonly description?: string | null;
  readonly switchable?: boolean;
  readonly reason?: string | null;
  readonly disabledReason?: string | null;
}

/**
 * A reason an operator typed is theirs and is shown as typed. Only the two the
 * platform writes itself are said again in the reader's language.
 */
export function inOperatorsWords<T extends NamedModule>(modules: readonly T[], t: Translator): readonly T[] {
  const said = (key: string, own: string) => {
    const words = t(key);
    return words === key ? own : words;
  };
  const why = (module: T, reason: string) => {
    if (reason === NO_REASON) return t('platform.stores.noReason');
    return module.switchable === false
      ? said(`platform.moduleFixed.${slug(module.moduleId)}`, reason)
      : reason;
  };
  return modules.map((module) => ({
    ...module,
    label: said(`platform.moduleName.${slug(module.moduleId)}`, module.label),
    ...(module.description
      ? { description: said(`platform.moduleAbout.${slug(module.moduleId)}`, module.description) }
      : {}),
    ...(module.reason ? { reason: why(module, module.reason) } : {}),
    ...(module.disabledReason ? { disabledReason: why(module, module.disabledReason) } : {}),
  }));
}
