/**
 * Content · api/content.metrics.ts
 * What this module puts on a dashboard: numbers, and the posts worked on last.
 * Layer: api.
 */

import { countRows, type DashboardRow, type MetricProvider } from '../../../core/dashboard';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { Query } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';

/** Enough to pick up where somebody left off. The list itself is one click away. */
const RECENT = 5;

type PostRow = { id: string; title: string; status: string; published_at: string | Date | null; updated_at: string | Date };

export function contentMetrics(executor: QueryExecutor, dialect: SqlDialect): MetricProvider {
  const query = new Query(executor, dialect, { storeScopedTables: ['blog_posts'] });

  const recentPosts = async (): Promise<readonly DashboardRow[]> => {
    requireStoreContext('dashboard.recentPosts');
    const rows = await query
      .table<PostRow>('blog_posts')
      .select('id', 'title', 'status', 'published_at', 'updated_at')
      .whereNull('deleted_at')
      .orderBy('updated_at', 'DESC')
      .orderBy('id', 'DESC')
      .limit(RECENT)
      .get();
    const now = Date.now();
    return rows.map((row) => {
      const published = row.status === 'published';
      // The same three answers as the list of posts gives.
      const scheduled = published && row.published_at !== null && new Date(row.published_at).getTime() > now;
      return {
        id: row.id,
        title: row.title,
        status: scheduled
          ? { label: 'cms.visibility.scheduled', tone: 'info' as const }
          : published
            ? { label: 'articles.visibility.visible', tone: 'success' as const }
            : { label: 'articles.visibility.hidden', tone: 'info' as const },
        at: new Date(row.updated_at).toISOString(),
        href: `/store/:handle/content/articles/${row.id}`,
      };
    });
  };

  return {
    moduleId: 'content',
    metrics: {
      publishedPages: countRows(executor, dialect, 'pages', { where: { status: 'published' } }),
      commentsWaiting: countRows(executor, dialect, 'blog_comments', { where: { status: 'pending' } }),
      draftPosts: countRows(executor, dialect, 'blog_posts', { where: { status: 'draft' } }),
    },
    lists: { recentPosts },
  };
}
