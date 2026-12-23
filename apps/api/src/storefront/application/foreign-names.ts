/**
 * Storefront · application/foreign-names.ts
 * Whether a theme expects another platform's names in the page.
 *
 * A theme written elsewhere selects sections by that platform's class and reads
 * its window global, so both are answered (`config/theme-compat.json`). A theme
 * that mentions neither gets neither: the page source of a site on our own
 * theme has no reason to name anybody else's product.
 *
 * Read from the theme's own files once per version of them.
 * Layer: application.
 */

import type { ThemeSource } from '../domain/theme-source';

export interface ForeignNames {
  readonly global: boolean;
  readonly wrapper: boolean;
}

type Scannable = ThemeSource & { manifest(): Promise<ReadonlySet<string>> };

/** Files that can hold a selector or a script. Translations hold neither. */
const READS = /^(?!locales\/).*\.(liquid|js|css|json)$/;
const KEPT = 200;
const answers = new Map<string, Promise<ForeignNames>>();

async function scan(theme: Scannable, names: readonly (string | null)[]): Promise<ForeignNames> {
  const found = names.map(() => false);
  for (const path of await theme.manifest()) {
    if (!READS.test(path)) continue;
    const text = await theme.read(path);
    names.forEach((name, index) => {
      if (name && text?.includes(name)) found[index] = true;
    });
    if (found.every((hit, index) => hit || !names[index])) break;
  }
  return { global: found[0] === true, wrapper: found[1] === true };
}

export async function foreignNamesIn(
  theme: Scannable,
  names: { readonly global?: string | null; readonly wrapper?: string | null },
): Promise<ForeignNames> {
  const wanted = [names.global ?? null, names.wrapper ?? null];
  if (wanted.every((name) => name === null)) return { global: false, wrapper: false };

  const version = await theme.reuseKey?.();
  if (version === undefined) return scan(theme, wanted);

  const key = JSON.stringify([version, ...wanted]);
  let answer = answers.get(key);
  if (!answer) {
    answer = scan(theme, wanted);
    // A failed read is not an answer; the next page asks again.
    answer.catch(() => answers.delete(key));
    answers.set(key, answer);
    if (answers.size > KEPT) answers.delete(answers.keys().next().value as string);
  }
  return answer;
}
