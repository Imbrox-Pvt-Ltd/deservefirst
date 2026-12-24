/**
 * Content · infrastructure/restore-entry-names.ts
 * Gives entries back the emoji their names lost when names were first kept.
 *
 * Migration 0023 copied names out of the values, and on MariaDB everything
 * beyond three bytes became a question mark. The values never lost anything, so
 * each name is read from them again. Run once by migration 0039, over every
 * store; running it again changes nothing.
 *
 * Neither the version nor the date of an entry moves: nobody edited it.
 *
 * Scope: platform. No request runs this.
 * Layer: infrastructure.
 */

import { and, as, col, compare, contains, type Query } from '../../../core/query';

interface Row extends Record<string, unknown> {
  readonly id: string;
  readonly stored: string;
  readonly named_by: string;
  readonly entry_values: unknown;
}

const AT_ONCE = 1000;
/** What the column holds, in characters. */
const LINE = 255;
const LOST = /[\u{10000}-\u{10ffff}]/u;

function nameIn(row: Row): string | null {
  const values: unknown = typeof row.entry_values === 'string' ? JSON.parse(row.entry_values) : row.entry_values;
  const value = (values as Record<string, unknown> | null)?.[row.named_by];
  return typeof value === 'string' ? [...value].slice(0, LINE).join('') : null;
}

export async function restoreEntryNames(query: Query): Promise<number> {
  let restored = 0;
  for (let after = ''; ; ) {
    const rows = await query
      .table<Row>('metaobject_entries', { scope: 'none', alias: 'e' })
      .select(
        as(col('e.id'), 'id'),
        as(col('e.display_name'), 'stored'),
        as(col('d.display_name_key'), 'named_by'),
        as(col('e.values'), 'entry_values'),
      )
      .join(
        'metaobject_definitions',
        and(compare(col('d.store_id'), '=', col('e.store_id')), compare(col('d.id'), '=', col('e.definition_id'))),
        'd',
      )
      .where('e.id', '>', after)
      .whereCondition(contains('e.display_name', '?'))
      .orderBy('e.id', 'ASC')
      .limit(AT_ONCE)
      .get();
    for (const row of rows) {
      const name = nameIn(row);
      if (name === null || name === row.stored || !LOST.test(name)) continue;
      restored += await query.table('metaobject_entries', { scope: 'none' }).where('id', row.id).update({ display_name: name });
    }
    if (rows.length < AT_ONCE) return restored;
    after = rows[rows.length - 1]!.id;
  }
}
