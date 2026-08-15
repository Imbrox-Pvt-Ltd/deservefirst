/**
 * UI · templates/row-name.ts
 * A human name for one list row.
 *
 * Its own module with no imports, so it can be tested from plain Node — and so
 * every list screen answers this question the same way rather than each one
 * inventing a label.
 * Layer: ui.
 */

/**
 * Ordered by how much each field identifies the record: a title beats a name
 * beats a handle beats an email.
 *
 * Returns `null` rather than a made-up name when the row has none, and that is
 * the whole point of the signature. It used to answer `` `row ${index + 1}` ``,
 * which is an English word this module could not translate and the caller could
 * not tell apart from a merchant's own title — so a French list announced
 * "Sélectionner row 4" (**B73-004**). What a row is CALLED when nothing names
 * it is a question for the render edge, which has a translator; what a row is
 * called when the merchant named it is a question for this module, which must
 * never translate the answer (**B67-003**).
 */
export function nameOfRow(row: Record<string, unknown>): string | null {
  for (const key of ['title', 'name', 'handle', 'email', 'displayName', 'label']) {
    const value = row[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return null;
}
