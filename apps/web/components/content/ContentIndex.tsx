'use client';

/**
 * Web · components/content/ContentIndex.tsx
 * The posts list and the pages list: what a row shows and what a selection can do.
 *
 * Built on `EntityList` like every other list. What is here is the part only
 * content has — a thumbnail, a visibility that may be a promise, and actions
 * over several rows. Each row succeeds or fails alone, so the answer counts
 * both instead of claiming everything worked.
 * Layer: web.
 */

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, useTransition } from 'react';

import { formatStoreTime, type Connection, type SavedView } from '@deservefirst/contracts';
import { Badge, Banner, BlockStack, Modal, Text, toast, useTranslate, type ViewActions } from '@deservefirst/ui';

import { bulkPages, bulkPosts, type BulkOutcome } from '../../app/actions/content-admin';
import { CONTENT_ORDER, type BlogRecord, type ContentResult, type ContentRights, type StoreClock } from '../../lib/content-admin';
import { attempt } from '../../lib/content-attempt';
import { smallCopyOf } from '../../lib/media';
import { chipFor, type FieldListData } from '../../lib/field-lists';
import { EntityList, type DeclaredColumn, type DeclaredFilter } from '../EntityList';
import { useFieldTools } from './FieldTools';
import { useRefusalText } from './SaveFrame';
import { MenuItemsTo } from './MenuItemsTo';
import { StoredPicture } from './StoredPicture';
import { TagsField } from './TagsField';
import { useBulkEdit, type EditableField } from './use-bulk-edit';
import { useFreshList } from './use-fresh-list';

export type ContentRow = { readonly id: string } & Readonly<Record<string, unknown>>;

type Action = 'publish' | 'unpublish' | 'delete' | 'add_tags' | 'remove_tags';

export function ContentIndex({
  kind,
  handle,
  connection,
  columns,
  filters,
  views,
  viewActions,
  blogs = [],
  tags = [],
  clock,
  now,
  rights,
  list,
  fields,
}: {
  kind: 'post' | 'page';
  handle: string;
  connection: Connection<ContentRow>;
  columns: readonly DeclaredColumn[];
  filters: readonly DeclaredFilter[];
  views: readonly SavedView[];
  viewActions: ViewActions;
  blogs?: readonly BlogRecord[];
  tags?: readonly string[];
  clock: StoreClock;
  /** When the server drew this, so a row reads the same before and after hydration. */
  now: number;
  rights: ContentRights;
  list: FieldListData;
  fields: readonly EditableField[];
}) {
  const t = useTranslate();
  const router = useRouter();
  const address = useSearchParams();
  /** By a view as well as by words: an empty Hidden says nothing about the store. */
  const filtered = Boolean(address.get('query') || views.find(({ id }) => id === address.get('savedViewId'))?.query);
  useFreshList(now);
  const tools = useFieldTools(list, views);
  const refusalText = useRefusalText();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState<{ action: Action; ids: readonly string[] } | null>(null);
  const [chosenTags, setChosenTags] = useState<readonly string[]>([]);
  const [note, setNote] = useState<{ tone: 'warning' | 'critical'; text: string; details: readonly string[] } | null>(null);
  /** Changing it starts the list again with nothing ticked. */
  const [round, setRound] = useState(0);

  const bulk = useBulkEdit({
    kind: kind === 'post' ? 'article' : 'page',
    handle,
    rows: connection.nodes.map((row) => ({ id: row.id, version: Number(row.version), title: String(row.title) })),
    fields,
    rights,
    nameOf: (row) => row.title,
  });

  const noun = kind === 'post' ? 'articles' : 'pages';
  const base = kind === 'post' ? `/store/${handle}/content/articles` : `/store/${handle}/pages`;

  const run = (action: Action, ids: readonly string[], words: readonly string[] = []) =>
    startTransition(async () => {
      const result: ContentResult<BulkOutcome> =
        kind === 'post'
          ? await attempt(() => bulkPosts(action, ids, words))
          : await attempt(() => bulkPages(action as 'publish' | 'unpublish' | 'delete', ids));
      setAsking(null);
      setChosenTags([]);
      if (!result.ok || !result.data) {
        return setNote({ tone: 'critical', text: refusalText(result), details: [] });
      }
      const { succeeded, failed } = result.data;
      const nameOf = (id: string) =>
        String(connection.nodes.find((row) => row.id === id)?.title ?? id);
      if (failed.length === 0) {
        setNote(null);
        toast(t('cms.bulk.done', { done: succeeded.length }));
      } else setNote({
        tone: succeeded.length === 0 ? 'critical' : 'warning',
        text: t('cms.bulk.partial', {
          done: succeeded.length,
          failed: failed.length,
        }),
        details: failed.map(
          (entry) => t('kit.about', { name: nameOf(entry.id), value: entry.reason ? t(entry.reason) : entry.message }),
        ),
      });
      setRound((current) => current + 1);
      router.refresh();
    });

  const ask = (action: Action) => (ids: readonly string[]) => {
    if (ids.length > 0) setAsking({ action, ids });
  };
  const immediately = (action: Action) => (ids: readonly string[]) => {
    if (ids.length > 0) run(action, ids);
  };

  const date = (value: unknown, withTime = false) =>
    formatStoreTime(value as string | null, { ...clock, withTime }) ?? '—';

  const renderers = {
    image: (row: ContentRow) => {
      const image = row.image as { url: string; alt: string } | null | undefined;
      return image ? (
        <StoredPicture
          small
          // Twice the 40 pixels it is drawn at, for a dense screen.
          src={smallCopyOf(image.url, 80)}
          alt={image.alt}
          style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 6, display: 'block' }}
        />
      ) : null;
    },
    title: (row: ContentRow) => (
      <Link
        href={`${base}/${row.id}`}
        // Fifty rows would otherwise ask the API for fifty editors nobody opened.
        prefetch={false}
        onClick={(event) => event.stopPropagation()}
      >
        {String(row.title)}
      </Link>
    ),
    blogId: (row: ContentRow) => blogs.find((blog) => blog.id === row.blogId)?.title ?? '—',
    authorName: (row: ContentRow) => 
      String(row.authorName ?? row.author ?? '') || (row.authorUserId ? t('cms.author.unnamed') : '—'),
    status: (row: ContentRow) => {
      const promised = (kind === 'post' ? row.publishedAt : row.scheduledAt) as string | null;
      const future = Boolean(promised) && new Date(promised!).getTime() > now;
      const visible = row.status === 'published' && !(kind === 'post' && future);
      const scheduled = kind === 'post' ? row.status === 'published' && future : !visible && future;
      return (
        <BlockStack gap="50">
          <div>
            <Badge tone={visible ? 'success' : 'info'}>
              {t(`${kind === 'post' ? 'articles' : 'page'}.visibility.${visible ? 'visible' : 'hidden'}`)}
            </Badge>
          </div>
          {scheduled ? (
            <Text as="span" tone="subdued" variant="bodySm">
              {t('cms.schedule.until', { date: date(promised, true) })}
            </Text>
          ) : null}
        </BlockStack>
      );
    },
    publishedAt: (row: ContentRow) => date(row.publishedAt),
    updatedAt: (row: ContentRow) => date(row.updatedAt),
  };

  const tagging = asking?.action === 'add_tags' || asking?.action === 'remove_tags';

  return (
    <>
      <div role="status" style={note ? { padding: '16px 16px 0' } : undefined}>
        {note ? (
          <Banner tone={note.tone} title={note.text} onDismiss={() => setNote(null)}>
            {note.details.map((line) => (
              <Text key={line} as="p">
                {line}
              </Text>
            ))}
          </Banner>
        ) : null}
      </div>

      {bulk.note}
      <EntityList<ContentRow>
        key={`${round} ${bulk.round}`}
        title={`${noun}.title`}
        handle={handle}
        urlSegment={kind === 'post' ? 'content/articles' : 'pages'}
        resourceName={{ singular: `${noun}.singular`, plural: `${noun}.plural` }}
        columns={columns}
        filters={filters}
        connection={connection}
        views={views}
        viewActions={viewActions}
        createLabel={rights.manage ? `${noun}.add` : undefined}
        secondaryActions={
          kind === 'post'
            ? [
                { label: 'blogs.manage', href: 'content/blogs' },
                // Nothing to moderate before the first post, so no way in either.
                ...(connection.nodes.length > 0 || filtered
                  ? [{ label: 'comments.manage', href: 'content/comments' }]
                  : []),
              ]
            : []
        }
        renderers={renderers}
        {...tools.bar}
        moreSorts={tools.sorts}
        defaultSort={CONTENT_ORDER}
        filterLabel={(filter) => chipFor(list.fields, filter, t)}
        bulkActions={[
          ...(rights.publish
            ? [
                { id: 'publish', label: t('cms.bulk.visible'), onAction: immediately('publish') },
                { id: 'unpublish', label: t('cms.bulk.hidden'), onAction: immediately('unpublish') },
              ]
            : []),
          ...bulk.setField,
          ...(kind === 'post' && rights.manage
            ? [
                { id: 'add_tags', label: t('cms.bulk.addTags'), onAction: ask('add_tags') },
                { id: 'remove_tags', label: t('cms.bulk.removeTags'), onAction: ask('remove_tags') },
              ]
            : []),
          ...(rights.manage
            ? [{ id: 'delete', label: t('cms.bulk.delete'), destructive: true, onAction: ask('delete') }]
            : []),
        ]}
      />

      {bulk.dialogs}
      {tools.dialog}

      <Modal
        open={asking?.action === 'delete'}
        destructive
        title={t('cms.bulk.delete.title', { count: asking?.ids.length ?? 0 })}
        onClose={() => setAsking(null)}
        primaryAction={{
          content: t('cms.delete.confirm'),
          loading: pending,
          disabled: pending,
          onAction: () => asking && run('delete', asking.ids),
        }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setAsking(null) }}
      >
        <BlockStack gap="300">
          <Text as="p">{t('cms.bulk.delete.body')}</Text>
          {asking?.action === 'delete' ? (
            <MenuItemsTo target={kind === 'post' ? 'article' : 'page'} ids={asking.ids} />
          ) : null}
        </BlockStack>
      </Modal>

      <Modal
        open={tagging}
        title={t(asking?.action === 'remove_tags' ? 'cms.bulk.removeTags' : 'cms.bulk.addTags')}
        onClose={() => {
          setAsking(null);
          setChosenTags([]);
        }}
        primaryAction={{
          content: t('cms.bulk.apply'),
          loading: pending,
          disabled: pending || chosenTags.length === 0,
          onAction: () => asking && run(asking.action, asking.ids, chosenTags),
        }}
        secondaryAction={{
          content: t('cms.cancel'),
          onAction: () => {
            setAsking(null);
            setChosenTags([]);
          },
        }}
      >
        <TagsField value={chosenTags} onChange={setChosenTags} used={tags} inDialog disabled={pending} />
      </Modal>
    </>
  );
}
