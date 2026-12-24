/**
 * Core · list-views/sql-list-views.ts
 * The saved views of one person in one store.
 *
 * The store comes from the request and the person is in every statement, so a
 * view of somebody else is not there, whoever asks for it by its id.
 * Layer: core/infrastructure.
 */

import { createHash, randomUUID } from 'node:crypto';

import type { FilterToken, SortSpec } from '@deservefirst/contracts';

import type { QueryExecutor } from '../list-engine';
import type { SqlDialect } from '../list-engine/dialect';
import { Query } from '../query';
import type { ViewContent } from './list-view';

export interface StoredView extends ViewContent {
  readonly id: string;
  readonly name: string;
  readonly version: number;
}

/** Whose views, and of which list. */
export interface ViewOwner {
  readonly userId: string;
  readonly list: string;
}

type Row = Record<string, unknown>;

/** Unique in the store: one name once per person and list, whatever its case. */
const handleOf = ({ userId, list }: ViewOwner, name: string): string =>
  createHash('sha256').update(JSON.stringify([userId, list, name.toLowerCase()])).digest('hex');

const contentOf = (value: unknown): ViewContent => {
  const { text, filters, sort } = (typeof value === 'string' ? JSON.parse(value) : value ?? {}) as Partial<ViewContent>;
  return { text: text ?? '', filters: (filters ?? []) as FilterToken[], sort: (sort ?? null) as SortSpec | null };
};

const viewOf = (row: Row): StoredView => ({
  id: String(row.id),
  name: String(row.name),
  version: Number(row.version),
  ...contentOf(row.content),
});

export class SqlListViews {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect) {
    this.query = new Query(executor, dialect, { storeScopedTables: ['list_views'] });
  }

  private views({ userId, list }: ViewOwner) {
    return this.query.table<Row>('list_views').where('user_id', userId).where('list_key', list);
  }

  /** In the order they were made, which is the order of the tabs. */
  async all(owner: ViewOwner): Promise<readonly StoredView[]> {
    return (await this.views(owner).orderBy('created_at').orderBy('id').get()).map(viewOf);
  }

  async find(owner: ViewOwner, id: string): Promise<StoredView | null> {
    const row = await this.views(owner).where('id', id).first();
    return row ? viewOf(row) : null;
  }

  async insert(owner: ViewOwner, name: string, { text, filters, sort }: ViewContent): Promise<StoredView> {
    const id = randomUUID();
    const at = new Date();
    await this.query.table<Row>('list_views').insert([{
      id,
      handle: handleOf(owner, name),
      created_at: at,
      updated_at: at,
      version: 1,
      user_id: owner.userId,
      list_key: owner.list,
      name,
      content: JSON.stringify({ text, filters, sort }),
    }]);
    return { id, name, version: 1, text, filters, sort };
  }

  /** False when somebody changed or deleted it since it was read. */
  async change(owner: ViewOwner, view: StoredView, expected: number): Promise<boolean> {
    const { text, filters, sort } = view;
    return (await this.views(owner).where('id', view.id).where('version', expected).update({
      handle: handleOf(owner, view.name),
      name: view.name,
      content: JSON.stringify({ text, filters, sort }),
      version: expected + 1,
      updated_at: new Date(),
    })) > 0;
  }

  async remove(owner: ViewOwner, id: string): Promise<boolean> {
    return (await this.views(owner).where('id', id).delete()) > 0;
  }
}
