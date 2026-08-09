/**
 * UI · i18n/translate.ts
 * The admin's translation path — the one it has never had.
 *
 * Every user-visible string in this admin has been an English literal sitting
 * in a component since the platform was written (`B18-006`). §4.9.1 has been
 * satisfied by filing dated debt for two batches; this is the thing the debt was
 * standing in for. It is deliberately small: a catalogue, a lookup with a
 * fallback chain, and interpolation. No dependency, no build step, no runtime
 * loader — because the reason admins end up with hardcoded English is usually
 * that the translation layer was too much trouble to reach for.
 *
 * The fallback chain is the part worth reading. A key resolves through
 * `fr-CA → fr → en → the key itself`, so a half-translated locale shows the
 * English sentence rather than a blank or a raw key, and a missing key shows the
 * key rather than an empty string — a screen that renders
 * `orders.filters.payment` is obviously broken, and a screen that renders
 * nothing looks finished.
 * Layer: ui.
 */

/** One locale's strings. Flat keys, because nesting only moves the problem. */
export type Catalogue = Readonly<Record<string, string>>;

export type Catalogues = Readonly<Record<string, Catalogue>>;

export interface Translator {
  (key: string, values?: Readonly<Record<string, string | number>>): string;
}

/** The locale every chain ends at, because something has to be complete. */
export const BASE_LOCALE = 'en';

/**
 * The locales to try, in order, for a requested one.
 *
 * `fr-CA` asks for Canadian French, then French, then English. Nothing clever:
 * a region falls back to its language, and every language falls back to the
 * base — which is what stops a partially translated admin from showing holes.
 */
export function localeChain(locale: string): readonly string[] {
  const wanted = locale.trim();
  if (wanted === '') return [BASE_LOCALE];

  const chain = [wanted];
  const language = wanted.split('-')[0]!;
  if (language !== wanted) chain.push(language);
  if (!chain.includes(BASE_LOCALE)) chain.push(BASE_LOCALE);
  return chain;
}

/**
 * Fills `{name}` placeholders.
 *
 * Left in place when a value is missing rather than replaced with `undefined`:
 * `Removed {name}` on a screen is a bug somebody can see and fix, and
 * `Removed undefined` is a bug somebody ships.
 */
export function interpolate(
  template: string,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  );
}

export function createTranslator(catalogues: Catalogues, locale: string): Translator {
  const chain = localeChain(locale);

  return (key, values) => {
    for (const candidate of chain) {
      const entry = catalogues[candidate]?.[key];
      if (typeof entry === 'string') return interpolate(entry, values);
    }

    /**
     * The key itself. Not an empty string, and not a thrown error: a missing
     * translation must be visible on the screen and must not take the screen
     * down with it.
     */
    return key;
  };
}
