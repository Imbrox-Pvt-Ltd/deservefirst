/**
 * UI · templates/applied-filter-label.ts
 * What an applied filter chip is allowed to say.
 *
 * `ListScreen` already receives `filterChoices` whose labels the caller has
 * translated — Status / Actif, Payment / Payé. The chip ignored them and
 * printed the URL token instead: `status: active`, `paymentStatus: paid`.
 * The chooser beside the chip spoke the merchant's language; the chip that
 * recorded the choice spoke the wire.
 *
 * Labels come from those choices and nowhere else. A value the chooser does
 * not know stays the token the merchant typed, because inventing Title Case
 * from `not-subscribed` is a cosmetic that only works in English. A filter
 * whose field has no chooser keeps the field name for the same reason.
 *
 * Its own module with no React, so the mapping can be tested from plain Node
 * the way `list-sort.ts` is.
 * Layer: ui.
 */

export interface AppliedFilterToken {
  readonly field: string;
  readonly operator?: string;
  readonly value: string;
}

export interface AppliedFilterChoice {
  readonly key: string;
  readonly label: string;
  readonly options: readonly { readonly label: string; readonly value: string }[];
}

/**
 * The words a chip shows for one applied filter.
 *
 * Equality keeps the `Field: Value` shape the chip already used. Any other
 * operator is kept, so `status:!active` cannot read as "Status: Active".
 */
export function appliedFilterLabel(
  filter: AppliedFilterToken,
  choices: readonly AppliedFilterChoice[] = [],
  /** Joins the two as the reader's language does: French has a space before the colon. */
  about: (field: string, value: string) => string = (field, value) => `${field}: ${value}`,
): string {
  const choice = choices.find((item) => item.key === filter.field);
  const field = choice?.label ?? filter.field;
  const option = choice?.options.find((item) => item.value === filter.value);
  const value = option?.label ?? filter.value;
  const operator = filter.operator && filter.operator !== ':' ? filter.operator : ':';

  if (operator === ':') return about(field, value);
  return `${field} ${operator} ${value}`;
}
