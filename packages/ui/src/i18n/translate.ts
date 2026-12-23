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

/** The values a refusal names modules in, one id or several. */
const MODULE_VALUES = ['module', 'dependents', 'dependencies'];

/** The word half of a catalogue key made from a module id: `gift-cards` is `giftCards`. */
const moduleSlug = (id: string): string =>
  id.replace(/-([a-z0-9])/g, (_, char: string) => char.toUpperCase());

/**
 * A refusal with modules called what the reader calls them.
 *
 * The API reasons in ids and answers in them. Named here, where every sentence
 * passes, so no screen can show `gift-cards is off` by forgetting to ask. What
 * the catalogue does not know, and what is already a name, stays as it came.
 */
function namingModules(
  values: Readonly<Record<string, string | number>> | undefined,
  nameOf: (key: string) => string | undefined,
): Readonly<Record<string, string | number>> | undefined {
  if (!values || !MODULE_VALUES.some((field) => field in values)) return values;
  return Object.fromEntries(
    Object.entries(values).map(([field, value]) => [
      field,
      MODULE_VALUES.includes(field)
        ? String(value)
            .split(', ')
            .map((id) => nameOf(`platform.moduleName.${moduleSlug(id)}`) ?? id)
            .join(', ')
        : value,
    ]),
  );
}

export function createTranslator(catalogues: Catalogues, locale: string): Translator {
  const chain = localeChain(locale);
  const find = (key: string): string | undefined =>
    chain
      .map((candidate) => catalogues[candidate]?.[key])
      .find((entry) => typeof entry === 'string');

  return (key, values) => {
    const entry = find(key);
    if (entry !== undefined) return interpolate(entry, namingModules(values, find));

    /**
     * The key itself. Not an empty string, and not a thrown error: a missing
     * translation must be visible on the screen and must not take the screen
     * down with it.
     */
    return key;
  };
}

/**
 * The reader's word for one value of a platform enum (**B82-019**).
 *
 * Twenty-six badges across the admin printed the wire's own word — `active`,
 * `draft`, `in-transit` — next to filter chips and banners the same screens had
 * already translated. The fix is the same three lines everywhere, which is
 * exactly why it belongs here once instead of four times: before this existed,
 * `ProductsList` had it as a closure, `CompanyDetail` and `ReceivingDetail` as
 * records, and the next screen would have invented a fourth spelling.
 *
 * Two things it does that a bare `` t(`ns.${value}`) `` cannot:
 *
 *   1. **Separators.** A catalogue key is `[a-zA-Z0-9]` between dots — no
 *      hyphen, no underscore — so `in-transit` and `client_transfer` have to
 *      become `inTransit` and `clientTransfer` before they can be looked up.
 *      Doing that at each call site is how one of them ends up spelled
 *      differently from the catalogue and silently renders the key.
 *   2. **The fallback.** `t()` returns an unrecognised key unchanged, so a
 *      value with no entry would put `stores.type.franchise` on somebody's
 *      screen — worse than the English it replaced. Comparing the result to the
 *      key tells the two apart, and an unknown value renders as the wire's own
 *      word instead.
 *
 * Only for PLATFORM enums. A merchant's own product type or vendor name must
 * never come through here: it would either return unchanged or, far worse, hit
 * a catalogue key by accident (**B67-003**).
 */
export function enumLabel(t: Translator, namespace: string, value: string): string {
  const key = `${namespace}.${value.replace(/[-_]([a-z0-9])/g, (_, char: string) => char.toUpperCase())}`;
  const label = t(key);
  return label === key ? value : label;
}
