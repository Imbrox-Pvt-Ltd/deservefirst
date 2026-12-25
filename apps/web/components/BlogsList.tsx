'use client';

/**
 * Web · components/BlogsList.tsx
 * The blogs a store's posts are filed under, in the reader's language.
 *
 * A client component between the route and its words, because the catalogue is
 * read by a hook. The route keeps the fetch and the refusal. A store has a
 * handful of blogs and they all come at once, so the search, the filter and the
 * order are applied here. They stand in the address, as in every other list.
 * Layer: web.
 */

import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import { storefrontPaths } from '@deservefirst/contracts';
import { EmptyState, ListScreen, useListState, useTranslate, type ListColumn } from '@deservefirst/ui';

import type { BlogRecord } from '../lib/content-admin';
import { useFreshList } from './content/use-fresh-list';
import { useStoreClock, useStoreTime } from './StoreTime';

const POLICIES = ['open', 'moderated', 'disabled'] as const;
/** By name, as somebody looks for one. */
const ORDER = { field: 'title', direction: 'asc' } as const;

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
  const { locale } = useStoreClock();
  const when = useStoreTime();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  useFreshList(now);
  const state = useListState({
    searchParams: new URLSearchParams(searchParams.toString()),
    pathname,
    navigate: (url, { replace }) => (replace ? router.replace(url, { scroll: false }) : router.push(url)),
  });
  const { text, filters, sort } = state.query;

  const policy = filters.find(({ field }) => field === 'commentPolicy')?.value;
  const words = text.toLocaleLowerCase(locale).split(/\s+/).filter(Boolean);
  const { field, direction } = sort ?? ORDER;
  const compare = (a: BlogRecord, b: BlogRecord) =>
    field === 'updatedAt'
      ? (a.updatedAt ?? '').localeCompare(b.updatedAt ?? '')
      : a.title.localeCompare(b.title, locale, { numeric: true });
  const shown = blogs
    .filter((blog) => !policy || blog.commentPolicy === policy)
    .filter((blog) => {
      const said = `${blog.title} ${blog.handle}`.toLocaleLowerCase(locale);
      return words.every((word) => said.includes(word));
    })
    .sort((a, b) => (direction === 'desc' ? compare(b, a) : compare(a, b)));

  const columns: ListColumn<BlogRecord>[] = [
    { id: 'title', title: t('blogs.field.title'), sortable: true, render: (blog) => blog.title },
    // From the contract, so it stays true if the storefront's routing moves.
    { id: 'handle', title: t('blogs.column.address'), render: (blog) => storefrontPaths.blog(blog.handle) },
    { id: 'commentPolicy', title: t('cms.comments.label'), render: (blog) => t(`cms.comments.${blog.commentPolicy}`) },
    { id: 'updatedAt', title: t('cms.column.updated'), sortable: true, render: (blog) => when(blog.updatedAt) || '—' },
  ];
  const base = `/store/${handle}/content/blogs`;
  const add = () => router.push(`${base}/new`);
  const none = blogs.length === 0;

  return (
    <ListScreen<BlogRecord>
      title={t('blogs.title')}
      backAction={{ content: t('articles.title'), url: `/store/${handle}/content/articles` }}
      // An empty store is offered it once, where the list would be.
      primaryAction={canManage && !none ? { label: t('cms.blogs.add'), onAction: add } : undefined}
      resourceName={{ singular: t('blogs.singular'), plural: t('blogs.plural') }}
      connection={{
        nodes: shown,
        totalCount: shown.length,
        pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
      }}
      columns={columns}
      views={[]}
      state={state}
      defaultSort={ORDER}
      filterChoices={[
        {
          key: 'commentPolicy',
          label: t('cms.comments.label'),
          options: POLICIES.map((value) => ({ value, label: t(`cms.comments.${value}`) })),
          onSelect: (value) => state.setFilter({ field: 'commentPolicy', operator: ':', value }),
        },
      ]}
      rowHref={(blog) => `${base}/${blog.id}`}
      onRowClick={(blog) => router.push(`${base}/${blog.id}`)}
      emptyState={
        none ? (
          <EmptyState
            heading={t('blogs.empty.title')}
            description={t('blogs.empty')}
            action={canManage ? { label: t('cms.blogs.create'), url: `${base}/new` } : undefined}
          />
        ) : undefined
      }
    />
  );
}
