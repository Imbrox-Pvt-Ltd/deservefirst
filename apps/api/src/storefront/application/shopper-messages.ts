/**
 * Storefront · application/shopper-messages.ts
 * The words the PLATFORM says to a shopper, in the shopper's language.
 *
 * **B66-001.** The admin has had a catalogue since Batch 18 (`packages/ui`);
 * the checkout has never had one, because the checkout is not a theme and not
 * the admin. It is rendered here — deliberately, so a merchant's theme edit can
 * never break the page that takes card details — and everything on it has been
 * an English literal since it was written.
 *
 * This is not that whole problem. It is the one piece this batch needs: a
 * discount refusal now arrives as a catalogue key with values, and something
 * has to turn that into a sentence a French shopper can read. Growing it into
 * the rest of the checkout's wording is a later pack, and naming it that way is
 * more honest than a helper called `t` that covers six strings.
 *
 * **Why not the admin's catalogue.** `packages/ui` is React and ships in the
 * admin bundle; the API does not depend on it and should not, for one string
 * table. The two are kept in step by `discount-refusals.test.mjs`, which
 * asserts every key the discounts domain can emit has an entry here in BOTH
 * languages — the guard that makes a deliberate duplication safe.
 *
 * The fallback chain is the admin's: `fr-CA → fr → en → the key itself`. A
 * missing key renders as the key, because a shopper seeing `discount.notValid`
 * is a bug somebody reports and a shopper seeing nothing is a bug nobody does.
 * Layer: application (pure).
 */

/** One locale's strings, flat — nesting only moves the problem. */
type Catalogue = Readonly<Record<string, string>>;

const EN: Catalogue = {
  'discount.notValid': 'That code is not valid.',
  'discount.notActive': 'That code is not active.',
  'discount.notStarted': 'That code starts on {starts}.',
  'discount.ended': 'That code ended on {ends}.',
  'discount.usedUp': 'That code has been used as many times as it allows.',
  'discount.belowMinimum': 'Add {shortfall} more to use this code.',
  'discount.currencyMismatch': 'That code is in {expected}, and this basket is in {basket}.',
};

const FR: Catalogue = {
  'discount.notValid': 'Ce code n’est pas valide.',
  'discount.notActive': 'Ce code n’est pas actif.',
  'discount.notStarted': 'Ce code commence le {starts}.',
  'discount.ended': 'Ce code a pris fin le {ends}.',
  'discount.usedUp': 'Ce code a été utilisé le nombre de fois qu’il autorise.',
  'discount.belowMinimum': 'Ajoutez {shortfall} de plus pour utiliser ce code.',
  'discount.currencyMismatch': 'Ce code est en {expected}, et ce panier est en {basket}.',
};

const CATALOGUES: Readonly<Record<string, Catalogue>> = { en: EN, fr: FR };

/** Every key this file answers for, so a test can sweep them. */
export const SHOPPER_MESSAGE_KEYS: readonly string[] = Object.keys(EN);

/** Every language it answers in. */
export const SHOPPER_LOCALES: readonly string[] = Object.keys(CATALOGUES);

/**
 * `fr-CA` asks for Canadian French, then French, then English.
 *
 * The same chain the admin walks, for the same reason: a region falls back to
 * its language and every language falls back to the one that is complete.
 */
function chain(locale: string): readonly string[] {
  const wanted = locale.trim().toLowerCase();
  if (wanted === '') return ['en'];

  const language = wanted.split('-')[0]!;
  return [...new Set([wanted, language, 'en'])];
}

/**
 * Fills `{name}` placeholders, leaving a missing one in place.
 *
 * `Add {shortfall} more` on a page is a bug somebody can see; `Add undefined
 * more` is a bug somebody ships.
 */
function interpolate(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  );
}

/**
 * A refusal, in the shopper's language.
 *
 * `fallback` is what to show when the key has no entry — the English sentence a
 * caller already had. Gift-card refusals travel through the same path and have
 * not been migrated, so they render their own words rather than a raw key
 * (their keys are dated in the register, not silently swallowed here).
 */
export function shopperMessage(
  locale: string,
  key: string,
  values: Readonly<Record<string, string | number>> = {},
  fallback?: string,
): string {
  for (const candidate of chain(locale)) {
    const template = CATALOGUES[candidate]?.[key];
    if (template !== undefined) return interpolate(template, values);
  }
  return fallback ?? key;
}
