'use client';

/**
 * Web · components/BlogsList.tsx
 * The blogs a store's posts are filed under, in the reader's language.
 *
 * A client component between the route and its words, because the catalogue is
 * read by a hook. The route keeps the fetch and the refusal. A plain table: a
 * store has a handful of blogs, so there is nothing to search or page through,
 * and nothing is done to several of them at once.
 * Layer: web.
 */

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { storefrontPaths } from '@deservefirst/contracts';
import { Card, EmptyState, IndexTable, Page, useTranslate } from '@deservefirst/ui';

import type { BlogRecord } from '../lib/content-admin';
import { useFreshList } from './content/use-fresh-list';

export function BlogsList({
  handle,
  blogs,
  canManage,
  now,
}: {
  handle: string;
  blogs: readonly BlogRecord[];
  canManage: boolean;
  /** When the server drew this. */
  now: number;
}) {
  const t = useTranslate();
  const router = useRouter();
  useFreshList(now);
  const add = `/store/${handle}/content/blogs/new`;
  const none = blogs.length === 0;

  return (
    <Page
      fullWidth
      title={t('blogs.title')}
      backAction={{ content: t('articles.title'), url: `/store/${handle}/content/articles` }}
      // An empty store is offered it once, where the list would be.
      primaryAction={canManage && !none ? { content: t('cms.blogs.add'), url: add } : undefined}
    >
      <Card padding="0">
        {none ? (
          <EmptyState
            heading={t('blogs.empty.title')}
            description={t('blogs.empty')}
            action={canManage ? { label: t('cms.blogs.create'), url: add } : undefined}
          />
        ) : (
          <IndexTable
            resourceName={{ singular: t('blogs.singular'), plural: t('blogs.plural') }}
            itemCount={blogs.length}
            selectable={false}
            headings={[
              { title: t('blogs.field.title') },
              { title: t('blogs.column.address') },
              { title: t('cms.comments.label') },
            ]}
          >
            {blogs.map((blog, position) => {
              const url = `/store/${handle}/content/blogs/${blog.id}`;
              return (
                <IndexTable.Row key={blog.id} id={blog.id} position={position} onClick={() => router.push(url)}>
                  <IndexTable.Cell asHeader>
                    <Link
                      href={url}
                      prefetch={false}
                      onClick={(event) => event.stopPropagation()}
                      style={{ color: 'inherit', fontWeight: 600 }}
                    >
                      {blog.title}
                    </Link>
                  </IndexTable.Cell>
                  {/* From the contract, so it stays true if the storefront's routing moves. */}
                  <IndexTable.Cell>{storefrontPaths.blog(blog.handle)}</IndexTable.Cell>
                  <IndexTable.Cell>{t(`cms.comments.${blog.commentPolicy}`)}</IndexTable.Cell>
                </IndexTable.Row>
              );
            })}
          </IndexTable>
        )}
      </Card>
    </Page>
  );
}
