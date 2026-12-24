/**
 * Content · infrastructure/sql-field-erasures.ts
 * The history of values destroyed for good: which field, how many records,
 * who and when.
 *
 * Kept in the timeline of what defined the field, which outlives its values.
 * Layer: infrastructure.
 */

import { createToolkitPorts } from '../../../core/entity-toolkit';
import type { EventBus } from '../../../core/event-bus/event-bus';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { Query } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import type { FieldErasure, FieldErasures } from '../application';

const ERASED = 'Erased the values of a removed field';
const MOST_SHOWN = 25;
const MOST_NAMED = 500;

type Change = { readonly field: string; readonly from: unknown };

function changesIn(value: unknown): readonly Change[] {
  const read: unknown = typeof value === 'string' ? JSON.parse(value) : value;
  return Array.isArray(read) ? (read as Change[]) : [];
}

export class SqlFieldErasures implements FieldErasures {
  private readonly query: Query;
  private readonly write: ReturnType<typeof createToolkitPorts>['recordTimeline'];

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    events: EventBus,
    /** What defines the fields: `metafield_definitions`, `metaobject_definitions`. */
    private readonly table: string,
    private readonly nameOf: (userId: string) => Promise<string | null>,
  ) {
    this.query = new Query(executor, dialect, { storeScopedTables: [`${table}_timeline`] });
    this.write = createToolkitPorts({ executor, dialect, events, ownerEntity: table, ownerTable: table }).recordTimeline;
  }

  async record(definitionId: string, name: string, records: number): Promise<void> {
    await this.write({
      ownerId: definitionId,
      message: ERASED,
      changes: [{ field: 'name', from: name, to: null }, { field: 'records', from: records, to: 0 }],
    });
  }

  async of(definitionIds: readonly string[]): Promise<readonly FieldErasure[]> {
    if (definitionIds.length === 0) return [];
    requireStoreContext('content.fieldErasures');
    const rows = await this.query
      .table<Record<string, unknown>>(`${this.table}_timeline`)
      .select('id', 'actor_id', 'changes', 'created_at')
      .whereIn('owner_id', definitionIds.slice(0, MOST_NAMED))
      .where('message', ERASED)
      .orderBy('created_at', 'DESC')
      .orderBy('id', 'ASC')
      .limit(MOST_SHOWN)
      .get();
    const people = [...new Set(rows.flatMap(({ actor_id: id }) => (id ? [String(id)] : [])))];
    const names = new Map(await Promise.all(people.map(async (id) => [id, await this.nameOf(id)] as const)));
    return rows.map((row) => {
      const was = new Map(changesIn(row.changes).map(({ field, from }) => [field, from]));
      return {
        id: String(row.id),
        name: String(was.get('name') ?? ''),
        records: Number(was.get('records') ?? 0),
        by: row.actor_id ? (names.get(String(row.actor_id)) ?? null) : null,
        at: new Date(row.created_at as string | Date).toISOString(),
      };
    });
  }
}
