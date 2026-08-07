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
 * beats a handle beats an email. The last resort is the row's POSITION, not its
 * id — a UUID identifies the record perfectly and tells the person listening
 * nothing, and "row 4" at least distinguishes it from row 5.
 */
export function nameOfRow(row: Record<string, unknown>, index: number): string {
  for (const key of ['title', 'name', 'handle', 'email', 'displayName', 'label']) {
    const value = row[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return `row ${index + 1}`;
}
