/**
 * Content · infrastructure/field-snapshot.ts
 * The `custom_fields` column of a saved version, read back.
 * Layer: infrastructure.
 */

import { parseJsonColumn } from '../../../core/database';
import type { FieldSnapshot } from '../application';

/** Null for a version from before fields were kept, which a restore leaves alone. */
export function snapshotFrom(column: unknown): FieldSnapshot | null {
  const parsed = parseJsonColumn(column);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  return Object.fromEntries(
    Object.entries(parsed).map(([id, value]) => [id, typeof value === 'string' ? value : null]),
  );
}
