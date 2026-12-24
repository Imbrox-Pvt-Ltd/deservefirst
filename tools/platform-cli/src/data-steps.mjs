/**
 * Platform CLI · data-steps.mjs
 * What a migration does that SQL cannot say.
 *
 * The file in `migrations/` keeps its number, its order and its checksum; the
 * work is a function of the API, run on the migration's own connection and
 * inside its transaction. Each one gives the same answer when it is run twice.
 * Layer: tooling.
 */

import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);

const STEPS = {
  '0037': async (dist, query) => {
    const { writeOneRedirectSpelling } = require(join(dist, 'storefront/infrastructure/one-redirect-spelling.js'));
    const { rewritten, retired } = await writeOneRedirectSpelling(query);
    if (rewritten + retired > 0) {
      console.log(`  0037 redirects: ${rewritten} brought to one spelling, ${retired} second rules for the same address deleted`);
    }
  },
  '0039': async (dist, query) => {
    const { restoreEntryNames } = require(join(dist, 'modules/content/infrastructure/restore-entry-names.js'));
    const restored = await restoreEntryNames(query);
    if (restored > 0) console.log(`  0039 entries: ${restored} names have their emoji back`);
  },
};

export async function runDataStep(root, connection, version) {
  const step = STEPS[version];
  if (!step) return;
  const dist = join(root, 'apps/api/dist');
  const { Query } = require(join(dist, 'core/query/index.js'));
  const { mysqlDialect } = require(join(dist, 'core/list-engine/dialect.js'));
  const executor = {
    query: async (sql, values = []) => (await connection.query(sql, values))[0],
    execute: async (sql, values = []) => ({ affectedRows: Number((await connection.query(sql, values))[0]?.affectedRows ?? 0) }),
  };
  // Nothing is declared scoped: a migration belongs to no store.
  await step(dist, new Query(executor, mysqlDialect, { storeScopedTables: [] }));
}
