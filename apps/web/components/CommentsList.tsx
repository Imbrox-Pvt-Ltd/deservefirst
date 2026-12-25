'use client';

/**
 * Web · components/CommentsList.tsx
 * The moderation queue, built from the ListScreen template: columns, filter
 * choices and the bulk decisions. Every visitor value is rendered as text.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';
import {
  Badge,
  Banner,
  enumLabel,
  ListScreen,
  Modal,
  Text,
  toast,
  useListState,
  useTranslate,
  type ListColumn,
  type ViewActions,
} from '@deservefirst/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { moderateComments } from '../app/actions/comments';
import { COMMENT_TONE, type CommentAction, type CommentPostDto, type CommentRow } from '../lib/comments';
import { useFormWork } from './platform/use-form-work';

/** Enough to decide on most comments without opening them. */
const PREVIEW_LENGTH = 140;

const preview = (body: string) =>
  body.length > PREVIEW_LENGTH ? `${body.slice(0, PREVIEW_LENGTH).trimEnd()}…` : body;

export function CommentsList({
  handle,
  connection,
  posts,
  views,
  viewActions,
  canManage,
}: {
  handle: string;
  connection: Connection<CommentRow>;
  posts: readonly CommentPostDto[];
  views: readonly SavedView[];
  viewActions: ViewActions;
  canManage: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const state = useListState({
    searchParams: new URLSearchParams(searchParams.toString()),
    pathname,
    navigate: (url, options) =>
      options.replace ? router.replace(url, { scroll: false }) : router.push(url),
  }, views);

  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<readonly string[] | null>(null);
  const [pending, startTransition] = useFormWork((sentence) => {
    setDeleting(null);
    setError(sentence);
  });
  // Remounts the list after a decision, so nothing already handled stays ticked.
  const [round, setRound] = useState(0);

  const statusLabel = (value: string) => enumLabel(t, 'comments.status', value);

  const run = (ids: readonly string[], action: CommentAction) =>
    startTransition(async () => {
      const result = await moderateComments(handle, ids, action);
      if (result.ok && result.failed === 0) toast(t('cms.bulk.done', { done: ids.length }));
      setError(
        !result.ok
          ? t(result.error)
          : result.failed > 0
            ? t('comments.partial', { failed: result.failed, total: ids.length })
            : null,
      );
      setDeleting(null);
      setRound((value) => value + 1);
      router.refresh();
    });

  const columns: ListColumn<CommentRow>[] = [
    { id: 'body', title: t('comments.column.comment'), lines: 2, render: (row) => preview(row.body) },
    {
      id: 'authorName',
      title: t('comments.column.author'),
      sortable: true,
      render: (row) => t('comments.author.withEmail', { name: row.authorName, email: row.authorEmail }),
    },
    { id: 'postId', title: t('comments.column.post'), render: (row) => row.postTitle ?? '—' },
    {
      id: 'status',
      title: t('comments.column.status'),
      render: (row) => <Badge tone={COMMENT_TONE[row.status]}>{statusLabel(row.status)}</Badge>,
    },
    { id: 'createdAt', title: t('comments.column.date'), sortable: true, render: (row) => row.date },
  ];

  const choice = (key: string, label: string, options: { label: string; value: string }[]) => ({
    key,
    label,
    options,
    onSelect: (value: string) => state.setFilter({ field: key, operator: ':', value }),
  });

  return (
    <>
      {error ? (
        <Banner tone="critical">
          <Text as="p">{error}</Text>
        </Banner>
      ) : null}
      <ListScreen<CommentRow>
        key={round}
        title={t('comments.title')}
        backAction={{ content: t('articles.title'), url: `/store/${handle}/content/articles` }}
        resourceName={{ singular: t('comments.singular'), plural: t('comments.plural') }}
        connection={connection}
        columns={columns}
        views={views}
        viewActions={viewActions}
        state={state}
        loading={pending}
        defaultSort={{ field: 'createdAt', direction: 'desc' }}
        filterChoices={[
          choice(
            'status',
            t('comments.column.status'),
            ['pending', 'published', 'spam'].map((value) => ({ label: statusLabel(value), value })),
          ),
          ...(posts.length > 0
            ? [
                choice(
                  'postId',
                  t('comments.column.post'),
                  posts.map((post) => ({ label: post.postTitle, value: post.postId })),
                ),
              ]
            : []),
        ]}
        bulkActions={
          canManage
            ? [
                { id: 'approve', label: t('comments.action.approve'), onAction: (ids) => run(ids, 'approve') },
                { id: 'spam', label: t('comments.action.spam'), onAction: (ids) => run(ids, 'spam') },
                { id: 'not_spam', label: t('comments.action.notSpam'), onAction: (ids) => run(ids, 'not_spam') },
                {
                  id: 'delete',
                  label: t('comments.action.delete'),
                  destructive: true,
                  onAction: (ids) => setDeleting(ids),
                },
              ]
            : []
        }
        rowHref={(row) => `/store/${handle}/content/comments/${row.id}`}
        onRowClick={(row) => router.push(`/store/${handle}/content/comments/${row.id}`)}
      />

      <Modal
        open={deleting !== null}
        destructive
        title={
          deleting?.length === 1
            ? t('comments.delete.title.one')
            : t('comments.delete.title.many', { count: deleting?.length ?? 0 })
        }
        onClose={() => setDeleting(null)}
        secondaryAction={{ content: t('comments.delete.cancel'), onAction: () => setDeleting(null) }}
        primaryAction={{
          content: t('comments.delete.confirm'),
          loading: pending,
          disabled: pending,
          onAction: () => run(deleting ?? [], 'delete'),
        }}
      >
        <Text as="p">{t('comments.delete.body')}</Text>
      </Modal>
    </>
  );
}
