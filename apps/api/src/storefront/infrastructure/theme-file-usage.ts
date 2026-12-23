/**
 * Storefront · infrastructure/theme-file-usage.ts
 * Which themes show one of the store's files.
 *
 * An image setting is an address inside a theme's own JSON, and a developer may
 * write one straight into a template or a stylesheet, so the question is asked of
 * the text: those files of every installed theme, and the editor's unpublished
 * drafts. Drafts count because deleting the picture somebody is
 * half way through placing is the same surprise a day earlier.
 * Layer: infrastructure.
 */

import { Query, asText, col, escapeLikeTerm, like } from '../../core/query';
import type { QueryExecutor } from '../../core/list-engine';
import type { SqlDialect } from '../../core/list-engine/dialect';
import { fileIdsLinkedIn, type FoundUsage, type UsageSource } from '../../modules/files/contracts';
import type { ThemeRecord } from '../domain';

const READ = /\.(?:json|liquid|css|js|svg)$/;

/** A theme's files, as every source that can be listed offers them. */
interface ReadableTheme {
  manifest(): Promise<Iterable<string>>;
  read(path: string): Promise<string | null>;
}

export class ThemeFileUsageSource implements UsageSource {
  readonly kind = 'theme' as const;
  private readonly query: Query;

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    private readonly themesOf: (storeId: string) => Promise<readonly ThemeRecord[]>,
    private readonly sourceFor: (theme: ThemeRecord) => ReadableTheme,
  ) {
    this.query = new Query(executor, dialect, { storeScopedTables: ['theme_drafts'] });
  }

  async find(storeId: string, files: readonly string[] | null): Promise<readonly FoundUsage[]> {
    const wanted = files === null ? null : new Set(files);
    if (wanted?.size === 0) return [];

    const drafts = await this.query
      .forStore(storeId)
      .table<Record<string, unknown>>('theme_drafts')
      .select({ expression: col('theme_id'), alias: 'theme_id' }, { expression: asText('document'), alias: 'body' })
      .whereNull('deleted_at')
      .whereCondition(like(asText('document'), `%${escapeLikeTerm(`/files/${storeId}/files/`)}%`))
      .get();

    const found: FoundUsage[] = [];
    for (const theme of await this.themesOf(storeId)) {
      const named = new Set<string>();
      const note = (text: string) => fileIdsLinkedIn(text, storeId).forEach((file) => named.add(file));

      const source = this.sourceFor(theme);
      for (const path of await source.manifest()) {
        if (READ.test(path)) note((await source.read(path)) ?? '');
      }
      for (const draft of drafts) if (draft.theme_id === theme.id) note(String(draft.body ?? ''));

      for (const file of named) {
        if (wanted && !wanted.has(file)) continue;
        found.push({ kind: this.kind, id: theme.id, parentId: null, title: theme.name, reach: 'always', file });
      }
    }
    return found;
  }
}
