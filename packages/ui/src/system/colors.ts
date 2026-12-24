/**
 * UI · system/colors.ts
 * Every colour the system can name, in both schemes.
 *
 * OURS. ADR 0006: the previous library's token VALUES are restricted along with
 * its code, so these are chosen rather than transcribed.
 *
 * Named by ROLE, never by appearance. `surface` is whatever a card sits on,
 * which is white in light and near-black in dark — a token called `white` would
 * be a lie in one of the two schemes, and the lie is what makes dark mode a
 * rewrite instead of a switch.
 *
 * Emitted as CSS custom properties on the document, so a component references
 * `var(--df-surface)` and never asks which scheme is active. That is what lets
 * the scheme change without a single component re-rendering.
 * Layer: ui.
 */

export interface ColorScale {
  /** The page itself, behind everything. */
  readonly bg: string;
  /** A card or panel sitting on the page. */
  readonly surface: string;
  /** A panel one level quieter — a rail, a filled input, a grouped row. */
  readonly surfaceSecondary: string;
  readonly surfaceHover: string;
  readonly surfaceSelected: string;

  readonly text: string;
  readonly textSecondary: string;
  readonly textDisabled: string;
  /** Text on a brand-filled surface. Not "white" — see the header. */
  readonly textOnBrand: string;

  readonly border: string;
  readonly borderStrong: string;

  /** What an admin page stands on. White in the light scheme, so a card is told by its line. */
  readonly sheet: string;
  /**
   * The one filled button of a screen. Ink rather than the brand's own colour,
   * as the reference draws it; the brand keeps the links, the focus and the mark.
   */
  readonly primary: string;
  readonly primaryHover: string;
  readonly textOnPrimary: string;
  /** A quiet button: a grey fill and no outline. */
  readonly fill: string;
  readonly fillHover: string;

  readonly brand: string;
  readonly brandHover: string;
  readonly brandActive: string;
  /**
   * Brand colour used as TEXT — links, and anything tinted rather than filled.
   *
   * A separate token from `brand` because the two have opposite requirements:
   * a fill has to be dark enough for its white label, and text has to be light
   * enough to read on the page behind it. In dark mode one value cannot be
   * both, and trying made white button labels fail at 3.22:1.
   */
  readonly link: string;
  readonly linkHover: string;

  readonly critical: string;
  readonly criticalSurface: string;
  readonly criticalText: string;
  readonly success: string;
  readonly successSurface: string;
  readonly successText: string;
  readonly warning: string;
  readonly warningSurface: string;
  readonly warningText: string;

  /** The full-bleed dark field the session-less screens sit on. */
  readonly inverseBg: string;
  readonly inverseText: string;
  readonly inverseTextSecondary: string;

  /** The ring drawn around whatever the keyboard is on. */
  readonly focusRing: string;

  /**
   * Illustration colours.
   *
   * Two, because an empty-state drawing needs one warm mass to carry it and one
   * line weight for the paper on top; everything else in the drawings is the
   * brand or plain white. Named as tokens rather than written into each SVG so
   * the deferred brand pass moves the illustrations with everything else, and
   * so dark mode does not need a second set of drawings.
   */
  readonly artWarm: string;
  readonly artLine: string;
}

const LIGHT: ColorScale = {
  bg: '#f1f2f4',
  surface: '#ffffff',
  surfaceSecondary: '#f7f8f9',
  surfaceHover: '#f1f2f4',
  surfaceSelected: '#e8eaed',

  text: '#1f2429',
  textSecondary: '#5c6670',
  textDisabled: '#9aa3ad',
  textOnBrand: '#ffffff',

  border: '#dfe3e8',
  // 3.12:1 on white. A field outline is a UI boundary and owes 3:1;
  // the previous value looked tidier and was 1.65:1.
  borderStrong: '#8a939c',

  sheet: '#ffffff',
  primary: '#1b1e22',
  primaryHover: '#33383e',
  textOnPrimary: '#ffffff',
  fill: '#eff0f2',
  fillHover: '#e3e5e8',

  brand: '#1f6feb',
  brandHover: '#1a5fd0',
  brandActive: '#154fb0',
  link: '#1a5fd0',
  linkHover: '#154fb0',

  critical: '#d72c0d',
  criticalSurface: '#fdf1f0',
  criticalText: '#8e1f0b',
  success: '#0f7a4a',
  successSurface: '#eefaf4',
  successText: '#0b5c38',
  warning: '#b5761a',
  warningSurface: '#fdf6ec',
  warningText: '#7a4e0f',

  inverseBg: '#16191d',
  inverseText: '#e7e9ec',
  inverseTextSecondary: '#a5adb6',

  focusRing: '#1f6feb',

  artWarm: '#e0b267',
  artLine: '#d6d9dd',
};

/**
 * Dark is authored in full, not derived.
 *
 * A generated inverse produces grey text on grey panels, because contrast is
 * not symmetric — a surface one step lighter than the page reads as raised in
 * dark and as dirty in light. The previous library's dark theme overrode 40
 * properties against its light theme's 452, and the gaps were exactly the ones
 * that left light panels on a dark page. Writing every value is the cheapest
 * way to be sure none is missing.
 */
const DARK: ColorScale = {
  bg: '#16191d',
  surface: '#22262b',
  surfaceSecondary: '#1c2024',
  surfaceHover: '#2b3036',
  surfaceSelected: '#343a41',

  text: '#e7e9ec',
  textSecondary: '#a5adb6',
  textDisabled: '#68717a',
  textOnBrand: '#ffffff',

  border: '#343a41',
  // 3.21:1 on the dark surface, for the same reason as light.
  borderStrong: '#6b747e',

  sheet: '#16191d',
  primary: '#e7e9ec',
  primaryHover: '#ffffff',
  textOnPrimary: '#16191d',
  fill: '#30363c',
  fillHover: '#3c434b',

  /**
   * Identical to light, which is not an oversight.
   *
   * A FILLED button supplies its own background, so its label's contrast has
   * nothing to do with the page behind it — the scheme is irrelevant to it. The
   * instinct to brighten a fill on hover in dark mode is what broke this twice:
   * a lighter blue reads better against a dark page and fails its own white
   * label (3.22:1, then 4.14:1). It darkens on hover in both schemes.
   */
  brand: '#1f6feb',
  brandHover: '#1a5fd0',
  brandActive: '#154fb0',
  link: '#6da3f9',
  linkHover: '#8ab4fb',

  critical: '#f2665a',
  criticalSurface: '#2e1c1a',
  criticalText: '#f7a8a0',
  success: '#3aab74',
  successSurface: '#152a22',
  successText: '#7fd3a9',
  warning: '#d99a3d',
  warningSurface: '#2b2318',
  warningText: '#e8bd7d',

  // The auth field stays dark in both schemes — it is the product's own
  // surface, not an inversion of the page.
  inverseBg: '#0f1215',
  inverseText: '#e7e9ec',
  inverseTextSecondary: '#a5adb6',

  focusRing: '#6da3f9',

  // Dimmer than light's, because the same amber on a near-black card is a
  // headlight. The line weight lifts instead of dropping, for the same reason.
  artWarm: '#a97f3d',
  artLine: '#3c434b',
};

export const SCHEMES = { light: LIGHT, dark: DARK } as const;

/** `bg` becomes `--df-bg`, `surfaceSecondary` becomes `--df-surface-secondary`. */
export function cssVarName(key: keyof ColorScale): string {
  return `--df-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/** The custom properties for one scheme, ready to write onto an element. */
export function cssVarsFor(scheme: keyof typeof SCHEMES): Record<string, string> {
  const scale = SCHEMES[scheme];
  const out: Record<string, string> = {};
  for (const key of Object.keys(scale) as (keyof ColorScale)[]) {
    out[cssVarName(key)] = scale[key];
  }
  return out;
}

/** `color('text')` → `var(--df-text)`. What components actually call. */
export function color(key: keyof ColorScale): string {
  return `var(${cssVarName(key)})`;
}
