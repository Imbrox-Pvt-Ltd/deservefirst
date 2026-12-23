/**
 * Core · platform/shard-directory-store.ts
 * Durable shard-directory rows, written on first use and never on resolve.
 * Resolve reads a stored row after a restart so `provisioned` survives the
 * process that wrote it.
 *
 * The directory itself lives in tenant-context, because placement is part of
 * the request context. Persistence lives here because it is platform state:
 * one row per store that has actually been used, on the platform settings
 * table rather than a new schema — Stage 1 must not wait on a migration to
 * reserve the indirection (§11.5).
 *
 * Scope: platform. A directory row names a store; it does not belong to one
 * tenant's data, and a storefront resolves it before any store-scoped read.
 * Layer: core.
 */

import { randomUUID } from 'node:crypto';

import { createMysqlPool, DIRECTORY_CONNECTIONS, MysqlExecutor } from '../database/mysql-executor';
import { mysqlDialect } from '../list-engine/dialect';
import { Query } from '../query';
import type { ShardDirectoryStore, ShardPlacement } from '../tenant-context/shard-directory';
import { STAGE1_SHARD } from '../tenant-context/shard-directory';

const TABLE = 'platform_settings';

/** Handle prefix. Unique on `platform_settings.handle`, so one row per store. */
export function directoryHandle(storeId: string): string {
  return `shard.dir.${storeId}`;
}

interface SettingRow extends Record<string, unknown> {
  handle: string;
  value: unknown;
}

export async function openMysqlShardDirectoryStore(
  url: string,
): Promise<{ store: ShardDirectoryStore; close: () => Promise<void> }> {
  const pool = await createMysqlPool(url, DIRECTORY_CONNECTIONS);
  const executor = new MysqlExecutor({ pool });
  const query = new Query(executor, mysqlDialect, { storeScopedTables: [] });

  const table = () => query.table<SettingRow>(TABLE, { scope: 'none' });

  const store: ShardDirectoryStore = {
    async read(storeId: string): Promise<ShardPlacement | null> {
      const row = await table()
        .select('handle', 'value')
        .where('handle', directoryHandle(storeId))
        .whereNull('deleted_at')
        .first();
      return row ? placementFrom(storeId, row.value) : null;
    },

    async has(storeId: string): Promise<boolean> {
      const row = await table()
        .select('handle')
        .where('handle', directoryHandle(storeId))
        .whereNull('deleted_at')
        .first();
      return row !== null;
    },

    async write(placement: ShardPlacement): Promise<void> {
      const handle = directoryHandle(placement.storeId);
      const existing = await table()
        .select('handle')
        .where('handle', handle)
        .whereNull('deleted_at')
        .first();
      if (existing) return;

      try {
        await table().insert([
          {
            id: randomUUID(),
            handle,
            setting_key: handle,
            value: JSON.stringify({
              storeId: placement.storeId,
              shardKey: placement.shardKey || STAGE1_SHARD,
              provisioned: true,
            }),
            version: 1,
          },
        ]);
      } catch (error) {
        // Two first-uses can race: both see no row, both insert. The unique
        // handle is the lock; the loser treats the winner's row as success.
        const code = (error as { code?: string }).code;
        if (code !== 'ER_DUP_ENTRY') throw error;
      }
    },
  };

  return {
    store,
    close: () => pool.end(),
  };
}

function placementFrom(storeId: string, stored: unknown): ShardPlacement {
  const parsed = typeof stored === 'string' ? safeParse(stored) : stored;
  const record =
    parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : undefined;
  const shardKey = typeof record?.shardKey === 'string' ? record.shardKey : STAGE1_SHARD;
  return { storeId, shardKey, provisioned: true };
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
