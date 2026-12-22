/**
 * Storefront · domain/theme-global.ts
 * The window object a theme written elsewhere expects to find.
 *
 * Themes built for another platform read a global for a handful of facts about
 * the page they are on. Without it they throw on load, and the features that
 * depend on those facts stop: variant image swapping builds `undefined/…` URLs,
 * and the theme editor's own preview is told it is a live shop, so countdown
 * timers run and elements meant to be kept get removed.
 *
 * THE NAME IS NOT HERE. It comes from `config/theme-compat.json`, beside every
 * other foreign name that file records, for the reason that file states about
 * itself: it is data about somebody else's platform rather than our vocabulary.
 * Nothing in this module spells it.
 *
 * WHAT IS ABSENT MATTERS AS MUCH AS WHAT IS PRESENT.
 *
 * Their proprietary SDK objects are not stubbed. A stub that exists and does
 * nothing turns a clear "not defined" into a silent no-op, and a theme feature
 * that quietly does nothing is harder to diagnose than one that fails loudly.
 *
 * `loadFeatures` is the exception, and it is not a stub: its documented shape is
 * `onLoad(error)`, so answering it with an error is a truthful reply in the
 * caller's own vocabulary — "that feature cannot be loaded here". The reference
 * theme then does exactly the right thing with it: the photo viewer rejects its
 * promise, and the 3D viewer skips constructing the SDK object it would
 * otherwise have reached for. Saying nothing at all is what made it throw.
 *
 * The shop's own domain is not published, and that is a deliberate refusal
 * rather than an omission: the reference theme reads it for exactly one purpose,
 * to POST the shop, theme name and version to a third-party endpoint. Answering
 * it would switch on somebody else's telemetry about our merchants, using our
 * own compatibility layer to do it.
 * Layer: domain (pure).
 */

import { usableNonce } from './csp';

export interface ThemeGlobalFacts {
  /** True only while the theme editor is rendering the preview. */
  readonly designMode: boolean;
  /** The path the storefront is served from. `/` unless locale-prefixed. */
  readonly root: string;
  /** The currency the page's prices are in. */
  readonly currency: string;
  readonly locale: string;
}

/**
 * The values, as plain data.
 *
 * Separated from the script text so the decisions can be tested without parsing
 * HTML, and so there is one place to read what we do and do not answer.
 *
 * `rate` is 1 and says so: prices on the page are already in `currency`, and a
 * theme multiplying by this must not move them. When real conversion exists,
 * this is where it arrives.
 */
export function themeGlobalValues(facts: ThemeGlobalFacts): Record<string, unknown> {
  return {
    designMode: facts.designMode,
    // Their flag for "a preview that must not be interacted with". Ours never
    // is: the editor's preview is a working storefront.
    visualPreviewMode: false,
    routes: { root: facts.root },
    currency: { active: facts.currency, rate: 1 },
    locale: facts.locale,
  };
}

/**
 * A `<script>` defining the global, or an empty string.
 *
 * Empty when the data file names no global, so removing the entry removes the
 * behaviour — the file stays the single switch.
 *
 * `JSON.stringify` twice is not a mistake: the inner call builds the value, and
 * escaping `<` stops a `</script>` inside any string from ending the tag. The
 * HTML parser runs before the JavaScript one and does not know it is inside a
 * string, so this is the same hazard `| json` guards, in the same way.
 */
export function renderThemeGlobal(
  global: { readonly name: string; readonly answers: readonly string[] } | null,
  facts: ThemeGlobalFacts,
  nonce?: string | null,
): string {
  if (!global || global.name === '') return '';

  const values = themeGlobalValues(facts);
  /**
   * Only what the data file admits to answering.
   *
   * The list is the contract: adding a key here without adding it there
   * publishes something nobody agreed to publish.
   */
  const published = Object.fromEntries(
    Object.entries(values).filter(([key]) => global.answers.includes(key)),
  );

  const json = JSON.stringify(published)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  /**
   * The one function we answer, written out rather than serialised.
   *
   * It refuses in the shape the caller expects: every entry's `onLoad` is
   * called with an Error, which is what the API means by "this did not load".
   * Guarded by the same answers list as everything else, so the data file
   * remains the only switch.
   */
  const loader = global.answers.includes('loadFeatures')
    ? `f.loadFeatures=function(l,c){var e=new Error("feature not available on this platform");` +
      `(l||[]).forEach(function(x){if(x&&typeof x.onLoad==="function")x.onLoad(e)});` +
      `if(typeof c==="function")c(e)};`
    : '';

  const usable = usableNonce(nonce);
  const attribute = usable ? ` nonce="${usable}"` : '';

  /**
   * Assigned onto whatever is already there rather than replacing it.
   *
   * An app or a merchant's own snippet may have defined the object first, and
   * overwriting it would silently delete their properties.
   */
  const name = JSON.stringify(global.name);
  return (
    `<script${attribute}>(function(){var f=window[${name}]=window[${name}]||{};` +
    `Object.assign(f,${json});${loader}})();</script>`
  );
}
