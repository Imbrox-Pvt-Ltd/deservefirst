/**
 * UI · system/scales.ts
 * The scales every component measures itself against.
 *
 * OURS, not transcribed. ADR 0006 records why that distinction matters: the
 * library being replaced restricts its own token values, so copying its numbers
 * would carry the same problem as copying its code. These are chosen from what
 * the screens actually need.
 *
 * A 4px base, because it is the largest step that still expresses every gap the
 * screens use — 4, 8, 12, 16 all land on it, and an 8px base would force half
 * steps immediately. Names are ordinal rather than descriptive: `space-200` is
 * a position on a ladder, where `space-sm` invites an argument about whether
 * the next one is `space-smd`.
 * Layer: ui.
 */

/**
 * Multiples of 4px. The keys are the step × 100, so '200' is two steps.
 *
 * STRING keys, not numbers. Screens write `gap="400"`, and a numeric scale
 * would mean `gap={400}` — 59 files of churn for nothing, on a package whose
 * whole promise is that swapping what is behind it leaves screens alone.
 */
export const SPACE = {
  '0': '0',
  '50': '2px',
  '100': '4px',
  '150': '6px',
  '200': '8px',
  '300': '12px',
  '400': '16px',
  '500': '20px',
  '600': '24px',
  '800': '32px',
  '1000': '40px',
  '1200': '48px',
  '1600': '64px',
} as const;

export type SpaceToken = keyof typeof SPACE;

export const RADIUS = {
  '0': '0',
  '100': '4px',
  '200': '8px',
  '300': '12px',
  '400': '16px',
  '500': '20px',
  full: '9999px',
} as const;

export type RadiusToken = keyof typeof RADIUS;

/**
 * Type, as size/line-height/weight together.
 *
 * Bundled because they are never chosen independently — a 26px heading with a
 * 20px line height is a mistake, not a variant, and splitting them into three
 * scales is what lets that mistake be expressed.
 *
 * `control` is the size used inside inputs and buttons. It is deliberately its
 * own entry rather than an alias of `bodyMd`: form text stops tracking body
 * text the moment control heights are tuned, which is exactly what is coming.
 */
export const TYPE = {
  heading2xl: { fontSize: '30px', lineHeight: '36px', fontWeight: 500, letterSpacing: '-0.02em' },
  headingXl: { fontSize: '26px', lineHeight: '32px', fontWeight: 500, letterSpacing: '-0.02em' },
  headingLg: { fontSize: '20px', lineHeight: '26px', fontWeight: 500, letterSpacing: '-0.01em' },
  headingMd: { fontSize: '15px', lineHeight: '22px', fontWeight: 500, letterSpacing: '0' },
  headingSm: { fontSize: '13px', lineHeight: '20px', fontWeight: 500, letterSpacing: '0' },
  bodyLg: { fontSize: '16px', lineHeight: '24px', fontWeight: 400, letterSpacing: '0' },
  bodyMd: { fontSize: '13px', lineHeight: '20px', fontWeight: 400, letterSpacing: '0' },
  bodySm: { fontSize: '12px', lineHeight: '18px', fontWeight: 400, letterSpacing: '0' },
  bodyXs: { fontSize: '12px', lineHeight: '16px', fontWeight: 400, letterSpacing: '0' },
  control: { fontSize: '13px', lineHeight: '20px', fontWeight: 500, letterSpacing: '0' },
} as const;

export type TypeToken = keyof typeof TYPE;

/**
 * Control heights, as a scale rather than a constant. `large` is for the screens
 * before a store. Buttons and fields read theirs from `styles.css`, where a
 * phone can be given more room for a thumb: a button is 28px and a field 30px.
 */
export const CONTROL_HEIGHT = {
  slim: '28px',
  medium: '32px',
  large: '44px',
} as const;

export type ControlSize = keyof typeof CONTROL_HEIGHT;
