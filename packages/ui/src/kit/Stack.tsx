/**
 * UI · kit/Stack.tsx
 * The two stacking directions, and a grid. 354 usages between them.
 *
 * Two named components rather than one with a `direction` prop, because the
 * direction is the only thing a reader needs to know at a glance and
 * `<BlockStack>` says it where `<Stack direction="vertical">` makes them read a
 * prop to find out.
 *
 * "Block" and "inline" rather than "vertical" and "horizontal": they follow the
 * writing mode, so the same markup lays out correctly in a right-to-left
 * locale. Markets and languages are a shipped feature, so this is not
 * theoretical tidiness.
 * Layer: ui.
 */

import type { CSSProperties, FormEvent, ReactNode } from 'react';

import { SPACE, type SpaceToken } from '../system/scales';

type Align = 'start' | 'center' | 'end' | 'space-between';
type CrossAlign = 'start' | 'center' | 'end' | 'stretch' | 'baseline';

const JUSTIFY: Record<Align, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  'space-between': 'space-between',
};

const ALIGN: Record<CrossAlign, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  stretch: 'stretch',
  baseline: 'baseline',
};

export interface StackProps {
  readonly gap?: SpaceToken;
  /** Along the stacking direction. */
  readonly align?: Align;
  /** Across it. */
  readonly inlineAlign?: CrossAlign;
  readonly children: ReactNode;
}

export interface BlockStackProps extends StackProps {
  /**
   * The fields in here and the button marked `submit` are one form: Enter in a
   * field presses that button, and does nothing while it is disabled. Forms
   * cannot be nested. A string is the form's id, for a button elsewhere on the
   * page that names it with `formId`.
   */
  readonly form?: boolean | string;
}

/** Children stacked one above the next. */
export function BlockStack({ gap, align, inlineAlign, form, children }: BlockStackProps) {
  const Tag = form ? 'form' : 'div';
  return (
    <Tag
      {...(form
        ? {
            id: typeof form === 'string' ? form : undefined,
            // What is wrong is said by the screen, in the person's language.
            noValidate: true,
            onSubmit: (event: FormEvent) => event.preventDefault(),
          }
        : {})}
      style={{
        display: 'flex',
        flexDirection: 'column',
        ...(gap ? { gap: SPACE[gap] } : {}),
        ...(align ? { justifyContent: JUSTIFY[align] } : {}),
        ...(inlineAlign ? { alignItems: ALIGN[inlineAlign] } : {}),
        // Without this a flex child with long content refuses to shrink and
        // pushes the layout wider than its container.
        minWidth: 0,
      }}
    >
      {children}
    </Tag>
  );
}

export interface InlineStackProps extends StackProps {
  /**
   * Whether children may wrap onto another line. Defaults to true — a row that
   * cannot wrap overflows on a narrow screen, and the admin is used on narrow
   * screens. Set false for things that must stay on one line, like a row of
   * equal-width tiles.
   */
  readonly wrap?: boolean;
  /** Across the direction — vertical alignment for a row. */
  readonly blockAlign?: CrossAlign;
}

/** Children in a row, following the writing direction. */
export function InlineStack({
  gap,
  align,
  blockAlign = 'center',
  wrap = true,
  children,
}: InlineStackProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'row',
        flexWrap: wrap ? 'wrap' : 'nowrap',
        ...(gap ? { gap: SPACE[gap] } : {}),
        ...(align ? { justifyContent: JUSTIFY[align] } : {}),
        alignItems: ALIGN[blockAlign],
        minWidth: 0,
      }}
    >
      {children}
    </div>
  );
}

export interface InlineGridProps {
  /**
   * A column count, or explicit tracks like `"1fr auto"`.
   *
   * The string form is what a two-column row with a trailing action needs, and
   * it is the one case where a raw CSS value earns its place — a token scale
   * for track sizing would have to reinvent `fr`.
   */
  readonly columns: number | string | { readonly xs?: number; readonly sm?: number; readonly md?: number; readonly lg?: number };
  readonly gap?: SpaceToken;
  readonly blockAlign?: CrossAlign;
  readonly children: ReactNode;
}

/**
 * Resolves a column count to grid tracks.
 *
 * The responsive object collapses to its SMALLEST declared breakpoint rather
 * than its largest. Without a media query to switch on — the kit ships no
 * stylesheet — the mobile count is the safe one: too few columns is a tall
 * page, too many is a page that overflows sideways on a phone.
 */
/**
 * Responsive column counts, as custom properties the stylesheet reads.
 *
 * This used to collapse `{ xs: 1, sm: 3 }` to `columns.xs ?? columns.sm ?? …`,
 * which always answered `xs` when `xs` was present — so every responsive grid
 * in the product rendered ONE column at every width, on a 1400px screen, for
 * as long as the helper has existed. Three metric cards stacked into a column
 * of full-width bars is most of what "sparse" meant.
 *
 * Inline styles cannot carry a media query, so the breakpoints live in CSS and
 * only the counts come from here.
 */
function gridVars(columns: InlineGridProps['columns']): Record<string, string> {
  if (typeof columns === 'number') return { '--df-grid-xs': String(columns) };
  if (typeof columns === 'string') return {};
  const out: Record<string, string> = {};
  for (const key of ['xs', 'sm', 'md', 'lg'] as const) {
    const value = columns[key];
    if (value !== undefined) out[`--df-grid-${key}`] = String(value);
  }
  return out;
}

/** A fixed-column grid. For paired fields and label/value rows. */
export function InlineGrid({ columns, gap, blockAlign, children }: InlineGridProps) {
  // Explicit tracks stay inline — `"1fr auto"` has no breakpoints to honour.
  const explicit = typeof columns === 'string' ? columns : undefined;

  return (
    <div
      className="df-grid"
      style={{
        ...(explicit ? { gridTemplateColumns: explicit } : gridVars(columns)),
        ...(gap ? { gap: SPACE[gap] } : {}),
        ...(blockAlign ? { alignItems: ALIGN[blockAlign] } : {}),
      } as CSSProperties}
    >
      {children}
    </div>
  );
}
