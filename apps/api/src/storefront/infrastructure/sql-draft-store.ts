/**
 * Storefront · infrastructure/sql-draft-store.ts
 * A merchant's unsaved edits, kept where a restart cannot lose them.
 *
 * The in-memory store was right for tests and wrong for people: an editor that
 * forgets an afternoon's work because a server was redeployed is one nobody
 * trusts twice.
 *
 * Drafts live in their own table rather than in the theme's files. A draft
 * written into the theme would be visible to every customer the moment it was
 * saved, which is the single thing the editor must never do.
 * Layer: infrastructure.
 */

import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import { Query, add, col } from '../../core/query';
import { requireStoreContext } from '../../core/tenant-context';
import type { DraftStore } from '../application';
import type { TemplateDocument } from '../domain';

interface Row extends Record<string, unknown> {}

export class SqlDraftStore implements DraftStore {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly newId: () => string,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * `theme_drafts` is declared store-scoped, so the tenant reaches the WHERE
     * of every read, update and delete here — and the VALUES of the insert,
     * which is the one a hand-written repository forgets (B28-003).
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: ['theme_drafts'],
    }),
  ) {}

  private drafts() {
    // The context read stays: a draft written with no store in context is a bug
    // in the caller, and this says so at the call rather than at the database.
    requireStoreContext('storefront.drafts');
    return this.query.table<Row>('theme_drafts');
  }

  async read(themeId: string, templatePath: string): Promise<TemplateDocument | null> {
    const row = await this.drafts()
      .select('document', 'document_version')
      .where('theme_id', themeId)
      .where('template_path', templatePath)
      .whereNull('deleted_at')
      .first();
    if (!row) return null;

    const document = parseJson<Pick<TemplateDocument, 'sections' | 'extra'>>(row.document);
    if (!document?.sections) return null;

    return {
      templatePath,
      sections: document.sections,
      ...(document.extra ? { extra: document.extra } : {}),
      // The editor's version, not the row's. The row's changes on every
      // keystroke; the editor's is what a conflict check compares.
      version: Number(row.document_version ?? 1),
    };
  }

  /**
   * Writes the draft, replacing whatever was there.
   *
   * Upsert rather than read-then-write: two saves arriving together would
   * otherwise both find nothing and both insert, leaving a merchant with two
   * drafts for one template and no way to tell which the editor will read.
   */
  async write(themeId: string, document: TemplateDocument): Promise<void> {
    const at = new Date();
    const payload = JSON.stringify({
      sections: document.sections,
      ...(document.extra ? { extra: document.extra } : {}),
    });

    /**
     * Deliberately NOT filtered on `deleted_at`: a discarded draft for the same
     * template is the row to revive, and the update below clears the tombstone.
     * Skipping it would insert a second row for one template — the duplicate
     * this upsert exists to prevent.
     */
    const existing = await this.drafts()
      .select('id')
      .where('theme_id', themeId)
      .where('template_path', document.templatePath)
      .first();

    if (existing) {
      await this.drafts()
        .where('id', String(existing.id))
        .update({
          document: payload,
          document_version: document.version,
          updated_at: at,
          deleted_at: null,
          version: add(col('version'), 1),
        });
      return;
    }

    await this.drafts().insert([
      {
        id: this.newId(),
        theme_id: themeId,
        template_path: document.templatePath,
        document: payload,
        document_version: document.version,
        version: 1,
        created_at: at,
        updated_at: at,
      },
    ]);
  }

  async discard(themeId: string, templatePath: string): Promise<void> {
    await this.drafts()
      .where('theme_id', themeId)
      .where('template_path', templatePath)
      .delete();
  }

  async pending(themeId: string): Promise<readonly string[]> {
    const rows = await this.drafts()
      .select('template_path')
      .where('theme_id', themeId)
      .whereNull('deleted_at')
      .orderBy('template_path', 'ASC')
      .get();
    return rows.map((row) => String(row.template_path));
  }
}

/** JSON columns arrive parsed on some drivers and as a string on others. */
function parseJson<T>(value: unknown): T | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}
