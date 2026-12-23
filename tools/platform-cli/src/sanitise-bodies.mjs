/**
 * Platform CLI · sanitise-bodies.mjs
 * Cleans rich-text bodies that were stored before anything sanitised them.
 *
 * Batch 14 closed a stored cross-site scripting hole: a page body is rendered
 * by the theme unescaped, and nothing cleaned it on the way in, so a `<script>`
 * typed into the editor ran in every shopper's browser. The fix runs on WRITE —
 * which means a body written before the fix keeps serving whatever it holds
 * until somebody happens to save that page again.
 *
 * This is the other half: one pass over what is already stored. It is a
 * one-shot repair rather than a migration because it is not a schema change and
 * because it is safe to run repeatedly — the sanitiser is idempotent, so a
 * second run over clean content changes nothing.
 *
 * `--dry-run` reports what WOULD change without writing, because "this command
 * will rewrite every page body on your platform" deserves a look first.
 * Layer: tooling.
 */

import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);

/**
 * Every stored text the theme renders unescaped, and the profile its own write
 * path cleans it with.
 *
 * Named per field because they differ. A post's body keeps the colour, the
 * alignment and the video its editor offers; run through the default profile,
 * all three would be deleted from every post on the platform. A field added
 * here takes the profile its service passes to `sanitiseRichText`, and no other.
 *
 * `field` narrows a translations table to the rows that hold rich text. Those
 * rows have no version or deletion date of their own.
 */
export const RICH_TEXT_FIELDS = [
  { table: 'pages', column: 'body', label: 'pages', profile: 'staffContent' },
  { table: 'blog_posts', column: 'body', label: 'blog posts', profile: 'staffContent' },
  { table: 'blog_posts', column: 'excerpt', label: 'blog post excerpts', profile: 'default' },
  { table: 'policies', column: 'body', label: 'policies', profile: 'default' },
  { table: 'pages_translations', column: 'value', field: 'body', label: 'page translations', profile: 'staffContent' },
  { table: 'blog_posts_translations', column: 'value', field: 'body', label: 'blog post translations', profile: 'staffContent' },
  { table: 'blog_posts_translations', column: 'value', field: 'excerpt', label: 'blog post excerpt translations', profile: 'default' },
];

export async function sanitiseBodies(root, options = {}) {
  const distCore = join(root, 'apps/api/dist/core');
  if (!existsSync(distCore)) {
    throw new Error('Build first — `pnpm --filter @deservefirst/api run build`.');
  }

  const { createMysqlPool, MysqlExecutor } = require(join(distCore, 'database/mysql-executor.js'));
  // The SAME sanitiser the API runs on write. A second implementation here
  // would clean stored content to a different standard than new content.
  const { sanitiseRichText } = require(join(root, 'packages/contracts/dist/rich-text.js'));

  const url = options.url ?? process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL (or pass --url).');
  if (!url.startsWith('mysql')) {
    throw new Error('Only MySQL is wired here; the platform runs on it today.');
  }

  const pool = await createMysqlPool(url);
  /**
   * The executor rather than the raw pool: it returns rows and affected-row
   * counts in the shape the rest of the platform uses, so this command reads
   * and writes exactly as the API does.
   *
   * Unguarded on purpose — the tenant guard refuses a query with no store
   * predicate, and this pass is deliberately across every store. That is safe
   * here and nowhere else: it is a one-shot repair run by an operator with the
   * database URL, not a request path.
   */
  const executor = new MysqlExecutor({ pool });
  const changed = [];
  let scanned = 0;

  try {
    for (const { table, column, field, label, profile } of RICH_TEXT_FIELDS) {
      const rows = await executor.query(
        `SELECT \`id\`, \`store_id\`, \`${column}\` AS body FROM \`${table}\` WHERE ${
          field ? '\`field\` = ?' : '\`deleted_at\` IS NULL'
        }`,
        field ? [field] : [],
      );

      for (const row of rows) {
        scanned += 1;
        const body = row.body === null || row.body === undefined ? '' : String(row.body);
        if (body === '') continue;

        const result = sanitiseRichText(body, profile);
        if (result.html === body) continue;

        changed.push({
          table: label,
          id: String(row.id),
          storeId: String(row.store_id ?? ''),
          removed: result.removed,
        });

        if (!options.dryRun) {
          /**
           * The version is bumped and `updated_at` moved, because this IS a
           * change to the record. Leaving them alone would make a body that
           * quietly changed under a merchant look untouched in every audit and
           * every optimistic check.
           */
          await executor.execute(
            `UPDATE \`${table}\`
                SET \`${column}\` = ?${
                  field
                    ? ''
                    : ', \`updated_at\` = CURRENT_TIMESTAMP(3), \`version\` = \`version\` + 1'
                }
              WHERE \`id\` = ?`,
            [result.html, row.id],
          );
        }
      }
    }
  } finally {
    await pool.end?.();
  }

  return { scanned, changed, dryRun: Boolean(options.dryRun) };
}
