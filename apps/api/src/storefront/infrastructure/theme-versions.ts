/**
 * Storefront · infrastructure/theme-versions.ts
 * Immutable theme versions, and the pointer that decides which one is live.
 *
 * Two halves of the publish model. The files go to a version store keyed by a
 * content hash and are never modified; the row that says which version a theme
 * serves is what publishing moves.
 *
 * `applyRoleChange` is deliberately ONE statement rather than a transaction.
 * A single UPDATE is atomic on its own, so there is no window where a store has
 * two live themes or none — and the executor has no transaction API to reach
 * for, which would otherwise have been the first thing added here. A `CASE`
 * expression does the demote and the promote together.
 * Layer: infrastructure.
 */

import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

import { Query, add, caseWhen, col, compare } from '../../core/query';
import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import { requireStoreContext } from '../../core/tenant-context';
import type { ThemeRepository, ThemeVersionStore } from '../application';
import type { RoleChange, ThemeFile, ThemeRecord, ThemeSource } from '../domain';
import { confinePath } from '../domain';
import { FilesystemThemeSource } from './filesystem-theme-source';

/**
 * Versions written to disk, one directory per reference.
 *
 * The development and single-node path. Object storage is the production one
 * and uses the same layout as keys, which is why the reference is part of the
 * path rather than a column that maps to one.
 */
export class FilesystemThemeVersionStore implements ThemeVersionStore {
  constructor(private readonly root: string) {}

  private directory(themeId: string, versionRef: string): string {
    /**
     * Both parts are constrained before they become a path.
     *
     * A theme id comes from the database and a reference from a content hash,
     * so neither is attacker-controlled today — and both end up in a filesystem
     * path, which is exactly the sort of thing that stops being true quietly.
     */
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(themeId)) throw new Error(`Unusable theme id "${themeId}"`);
    if (!/^v_[0-9a-f]{16}$/.test(versionRef)) throw new Error(`Unusable version "${versionRef}"`);
    return join(this.root, themeId, versionRef);
  }

  async write(
    themeId: string,
    versionRef: string,
    files: readonly ThemeFile[],
  ): Promise<void> {
    const base = this.directory(themeId, versionRef);

    for (const file of files) {
      // The same confinement the renderer uses, so a version cannot hold a file
      // the renderer would later refuse to read.
      const confined = confinePath(file.path);
      const target = resolve(base, confined);
      if (!target.startsWith(resolve(base) + sep)) {
        throw new Error(`"${file.path}" would be written outside its version`);
      }
      await mkdir(dirname(target), { recursive: true });

      /**
       * A Buffer is written as bytes; only a string gets an encoding.
       *
       * Passing `'utf8'` alongside a Buffer is harmless, but the mistake this
       * guards against happened one layer up: the installer decoded every entry
       * as UTF-8 before it got here, so an 88-byte PNG became 118 bytes of
       * replacement characters and the storefront served it.
       */
      if (typeof file.contents === 'string') {
        await writeFile(target, file.contents, 'utf8');
      } else {
        await writeFile(target, file.contents);
      }
    }
  }

  async has(themeId: string, versionRef: string): Promise<boolean> {
    try {
      const entries = await readdir(this.directory(themeId, versionRef));
      return entries.length > 0;
    } catch {
      return false;
    }
  }

  sourceFor(
    themeId: string,
    versionRef: string,
  ): ThemeSource & { manifest(): Promise<ReadonlySet<string>> } {
    /**
     * `immutable`, and this is the directory that earns the word.
     *
     * A version reference is a content hash and `write` never revisits one —
     * publishing a change produces a different `v_` directory and moves the
     * pointer. So a file read from here cannot go stale, which is what lets the
     * cache skip revalidation and the engine keep compiled templates for the
     * life of the process (**B82-023**, **B82-024**). The development path,
     * which IS written in place, gets the revalidating default instead.
     */
    return new FilesystemThemeSource(this.directory(themeId, versionRef), { immutable: true });
  }

  /** Reads one file back, for tests and for a diff view. */
  async read(themeId: string, versionRef: string, path: string): Promise<string | null> {
    try {
      return await readFile(join(this.directory(themeId, versionRef), confinePath(path)), 'utf8');
    } catch {
      return null;
    }
  }
}

interface Row extends Record<string, unknown> {}

export class SqlThemeRepository implements ThemeRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    private readonly newId: () => string = () => `tv_${Date.now()}`,
    /**
     * Both tables declared store-scoped, so neither the publish nor the history
     * row names a tenant. `theme_versions` matters as much as `themes` here: a
     * history row written without one is a rollback target that belongs to
     * nobody.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: ['themes', 'theme_versions'],
    }),
  ) {}

  private themes() {
    requireStoreContext('storefront.themes');
    return this.query.table<Row>('themes');
  }

  private versions() {
    requireStoreContext('storefront.themes');
    return this.query.table<Row>('theme_versions');
  }

  /** The four columns a `ThemeRecord` is built from. */
  private static readonly COLUMNS = ['id', 'name', 'role', 'source_ref', 'updated_at'] as const;

  private toRecord(row: Row): ThemeRecord {
    return {
      id: String(row.id),
      name: String(row.name),
      role: String(row.role) as ThemeRecord['role'],
      versionRef: String(row.source_ref),
      ...(row.updated_at ? { updatedAt: new Date(row.updated_at as string).toISOString() } : {}),
    };
  }

  /**
   * Records an installed theme, always unpublished.
   *
   * The role is written here rather than taken as an argument, so there is no
   * call site that could install a theme straight into `main`. Publishing has
   * its own path, with its own preflight.
   *
   * `source_kind` describes where the VERSION STORE keeps files, which is the
   * filesystem today — not where they came from. Writing `object_store` because
   * an archive was uploaded made the resolver refuse the theme outright: it
   * gates on this column, object storage is not implemented, and a store whose
   * theme lives there resolves to nothing. The install succeeded, the promotion
   * succeeded, and the storefront went dark.
   */
  async create(input: { id: string; name: string; versionRef: string }): Promise<void> {
    const at = new Date();
    await this.themes().insert([
      {
        id: input.id,
        name: input.name,
        // Written here, never taken as an argument — see the note above.
        role: 'unpublished',
        source_kind: 'filesystem',
        source_ref: input.versionRef,
        created_at: at,
        updated_at: at,
        version: 1,
      },
    ]);
  }

  async byId(themeId: string): Promise<ThemeRecord | null> {
    const row = await this.themes()
      .select(...SqlThemeRepository.COLUMNS)
      .where('id', themeId)
      .whereNull('deleted_at')
      .first();
    return row ? this.toRecord(row) : null;
  }

  async mainTheme(): Promise<ThemeRecord | null> {
    const row = await this.themes()
      .select(...SqlThemeRepository.COLUMNS)
      .where('role', 'main')
      .whereNull('deleted_at')
      .first();
    return row ? this.toRecord(row) : null;
  }

  /**
   * Promotes one theme and demotes the previous live one, in a single statement.
   *
   * The `CASE` is what makes it atomic without a transaction: MySQL applies one
   * UPDATE wholly or not at all, so there is never a moment where a store has
   * two live themes or none. Doing it as two statements would leave that window
   * open on every publish, and it is the window a customer would land in.
   */
  async applyRoleChange(change: RoleChange): Promise<void> {
    const targets = [change.promote.themeId, ...(change.demote ? [change.demote.themeId] : [])];
    const at = new Date();
    const promoted = compare(col('id'), '=', change.promote.themeId);

    /**
     * Still ONE statement, and still for the reason above: MySQL applies one
     * UPDATE wholly or not at all, so no customer can land in a moment where
     * the store has two live themes or none.
     *
     * The comment this replaces was about building through a `Binder` so the
     * parameters could not fall out of order — the first version reused `p(1)`
     * for the three `id = ?` comparisons, which is right on Postgres and wrong
     * on MySQL, and put a timestamp in `source_ref` with matching counts and no
     * complaint. Three `CASE` expressions over one compiled statement is the
     * same guarantee without the discipline.
     */
    const affectedRows = await this.themes()
      .whereIn('id', targets)
      .update({
        role: caseWhen([{ when: promoted, then: 'main' }], 'unpublished'),
        source_ref: caseWhen([{ when: promoted, then: change.promote.versionRef }], col('source_ref')),
        published_at: caseWhen([{ when: promoted, then: at }], col('published_at')),
        updated_at: at,
        version: add(col('version'), 1),
      });

    if (affectedRows === 0) {
      throw new Error('No theme was published — the theme may belong to another store.');
    }

    // The history row is what a rollback reads. Written after the pointer moved,
    // so a failed publish leaves no record of one.
    await this.versions().insert([
      {
        id: this.newId(),
        theme_id: change.promote.themeId,
        version_ref: change.promote.versionRef,
        published_at: at,
        version: 1,
        created_at: at,
        updated_at: at,
      },
    ]);
  }

  /** Changes one theme that is not live, or says that none was changed. */
  private async change(themeId: string, values: Record<string, unknown>): Promise<boolean> {
    const affected = await this.themes()
      .where('id', themeId)
      .whereNull('deleted_at')
      .update({ ...values, updated_at: new Date(), version: add(col('version'), 1) });
    return affected > 0;
  }

  async rename(themeId: string, name: string): Promise<boolean> {
    return this.change(themeId, { name });
  }

  /** Saves without publishing: new files, same role. */
  async pointTo(themeId: string, versionRef: string): Promise<boolean> {
    return this.change(themeId, { source_ref: versionRef });
  }

  /**
   * Deletes a theme, unless it is the live one.
   *
   * The role is part of the statement and not only checked before it: a
   * publish between the check and the delete would take the site down.
   */
  async remove(themeId: string): Promise<boolean> {
    const affected = await this.themes()
      .where('id', themeId)
      .where('role', '!=', 'main')
      .whereNull('deleted_at')
      .update({ deleted_at: new Date(), version: add(col('version'), 1) });
    return affected > 0;
  }

  async history(themeId: string): Promise<readonly { versionRef: string; publishedAt: string }[]> {
    const rows = await this.versions()
      .select('version_ref', 'published_at')
      .where('theme_id', themeId)
      .orderBy('published_at', 'DESC')
      .limit(50)
      .get();

    return rows.map((row) => ({
      versionRef: String(row.version_ref),
      publishedAt: new Date(String(row.published_at)).toISOString(),
    }));
  }

  /** Every theme this store has, for the editor's theme picker. */
  async all(): Promise<readonly ThemeRecord[]> {
    const rows = await this.themes()
      .select(...SqlThemeRepository.COLUMNS)
      .whereNull('deleted_at')
      /**
       * The live theme first. This was `ORDER BY role = 'main' DESC`, which is
       * a MySQL spelling — a bare comparison used as a sort key. A `CASE` says
       * the same thing in the vocabulary both engines share, which is the whole
       * reason ordering goes through the adapter.
       */
      .orderByExpression(caseWhen([{ when: compare(col('role'), '=', 'main'), then: 0 }], 1), 'ASC')
      .orderBy('updated_at', 'DESC')
      .get();
    return rows.map((row) => this.toRecord(row));
  }
}
