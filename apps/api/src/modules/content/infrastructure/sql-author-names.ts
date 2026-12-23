/**
 * Content · infrastructure/sql-author-names.ts
 * Puts a person's name on posts they wrote before they had one.
 *
 * One store at a time, each named: a person may write for several, and nothing
 * here reads across them. Only posts credited to that account and naming nobody
 * are touched.
 * Layer: infrastructure.
 */

import type { StoreId } from '@deservefirst/contracts';

import type { Query } from '../../../core/query';

/** Answers how many posts now read differently. */
export async function nameAuthor(
  query: Query,
  storeId: StoreId,
  userId: string,
  name: string,
): Promise<number> {
  // The version stays: nobody's open editor holds a byline to lose.
  return query
    .forStore(storeId)
    .table('blog_posts')
    .where('author_user_id', userId)
    .whereNull('author')
    .whereNull('deleted_at')
    .update({ author: name, updated_at: new Date() });
}
