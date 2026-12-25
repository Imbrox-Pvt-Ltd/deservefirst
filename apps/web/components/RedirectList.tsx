'use client';

/**
 * Web · components/RedirectList.tsx
 * Where old links lead.
 *
 * The rules have been applied on every storefront request since the storefront
 * was built, and the platform has been writing them on a handle change since
 * Batch 10 — with nothing anywhere in the admin that could show one. A merchant
 * who renamed a page got a redirect they could neither see nor undo, which is a
 * worse kind of invisible than not having the feature.
 *
 * So the column that matters most is not the source or the target: it is who
 * made the rule. "Automatic" answers "why does this exist, I never set it up",
 * which is the first question this screen is asked, and it is the difference
 * between the platform looking helpful and looking haunted.
 * Layer: web.
 */

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  EmptyState,
  IndexFilters,
  IndexTable,
  Modal,
  Page,
  Pagination,
  Text,
  TextField,
  columnIsVisible,
  nextSort,
  sortDirectionFor,
  toast,
  useIndexResourceState,
  useLastAsked,
  useOwnViews,
  useTranslate,
  type ViewActions,
} from '@deservefirst/ui';
import { LIST_QUERY_PARAMS, serializeSort, type OwnListView, type SortSpec } from '@deservefirst/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { deleteRedirects, updateRedirect } from '../app/actions/redirect-editing';
import { createRedirect } from '../app/actions/redirects';
import { ADDED_WITHIN, type AddedWithin } from '../lib/redirects';
import { RedirectExport } from './RedirectExport';
import { RedirectImport } from './RedirectImport';
import { useStoreTime } from './StoreTime';
import { useLeave, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

export interface RedirectDto {
  readonly id: string;
  readonly path: string;
  readonly target: string;
  readonly createdBySystem: boolean;
  readonly createdAt: string | null;
}

/** A rule whose target no longer resolves, and why (**B41-003**). */
export interface StaleRedirectDto {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  /** A catalogue key, not a sentence — the column translates (**B74-002**). */
  readonly reason: string;
}

export interface RedirectListProps {
  readonly handle: string;
  readonly redirects: readonly RedirectDto[];
  /**
   * The rules that no longer lead anywhere.
   *
   * **B41-003 / B40-006.** The gap was filed as write-time validation, which
   * Batch 41 measured and found could never fire: a redirect is written on a
   * rename, so its target resolves by construction. It breaks LATER, when the
   * target is drafted or deleted — as the demo store's own
   * `/products/paper-notebook` did. A visitor gets a 301 into a 404, which is
   * worse than a plain 404 because the platform confirmed the address existed
   * before losing them.
   *
   * Reported per row rather than repaired. A target drafted for the afternoon
   * is not a rule to delete, and only the merchant knows which case this is.
   */
  readonly stale?: readonly StaleRedirectDto[];
  /** What the list is narrowed to. Lives in the URL, so a search is a link. */
  readonly query?: string;
  /** Only rules added in this long, or empty for any time. In the URL too. */
  readonly added?: AddedWithin | '';
  /** The views this person keeps of the list, the open one, and what can be done with them. */
  readonly views?: readonly OwnListView[];
  readonly viewId?: string;
  readonly viewActions?: ViewActions;
  /** The order the rows came in. */
  readonly sort?: SortSpec | null;
  /** The columns that are shown. Empty is all. */
  readonly columns?: readonly string[];
  readonly pageInfo?: {
    readonly totalCount?: number;
    readonly hasNextPage: boolean;
    readonly hasPreviousPage: boolean;
    readonly startCursor: string | null;
    readonly endCursor: string | null;
  };
}

/** The rule in the dialog: a new one, or the one being changed. */
interface Draft {
  readonly id: string | null;
  /** The rule as it was opened, so saving over somebody else's edit is refused. */
  readonly seen?: { readonly from: string; readonly to: string };
  readonly from: string;
  readonly to: string;
}

export function RedirectList({
  handle,
  redirects,
  stale = [],
  query = '',
  added = '',
  views = [],
  viewId = '',
  viewActions,
  sort = null,
  columns = [],
  pageInfo,
}: RedirectListProps) {
  const t = useTranslate();
  const when = useStoreTime();
  const router = useRouter();

  /**
   * A refusal in the merchant's own language (§4.9.4 / §9.24, **B74-002**).
   *
   * This screen printed `result.error` — the API's English `detail`, written
   * for a log — inside a Banner whose own chrome Batch 74 had just translated.
   * `reason` is a catalogue key and its params are data the merchant typed, so
   * `t()` renders the whole sentence. `error` remains the fallback for a
   * refusal that has not been migrated: showing yesterday's English beats
   * showing nothing.
   */
  const explain = (result: {
    reason?: string;
    params?: Readonly<Record<string, string | number>>;
    error?: string;
  }) => (result.reason ? t(result.reason, result.params ?? {}) : (result.error ?? t('redirect.failed')));

  const brokenById = new Map(stale.map((entry) => [entry.id, entry.reason]));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [removing, setRemoving] = useState<readonly string[] | null>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork((sentence) => {
    // Beside the fields when a dialog is open, on the page when it is not.
    if (draft) return setDraftError(sentence);
    setRemoving(null);
    setError(sentence);
  });
  const opened = redirects.find((redirect) => redirect.id === draft?.id);
  useUnsavedChanges(
    draft !== null &&
      (draft.from !== (draft.seen?.from ?? opened?.path ?? '') ||
        draft.to !== (draft.seen?.to ?? opened?.target ?? '')),
  );
  const leave = useLeave();
  const selection = useIndexResourceState(redirects);

  const openView = views.find(({ id }) => id === viewId);
  const here = new URLSearchParams({
    ...(query === '' ? {} : { query }),
    ...(added === '' ? {} : { added }),
    ...(openView ? { savedViewId: openView.id } : {}),
    ...(sort ? { order: serializeSort(sort)! } : {}),
    ...(columns.length === 0 ? {} : { [LIST_QUERY_PARAMS.columns]: columns.join(',') }),
  });
  const address = useLastAsked(here.toString());
  const go = (next: Readonly<Record<string, string | null>>) => {
    const params = address.now();
    // Another question starts at its first page.
    for (const cursor of [LIST_QUERY_PARAMS.cursor, LIST_QUERY_PARAMS.before]) params.delete(cursor);
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const text = params.toString();
    address.sent(params);
    router.push(`/store/${handle}/redirects${text === '' ? '' : `?${text}`}`);
  };

  const selectView = (id: string | null) => {
    const chosen = views.find((view) => view.id === id);
    // One made a moment ago is not in the list yet, and holds what is searched for now.
    go(id && !chosen ? { savedViewId: id } : { savedViewId: id, query: chosen?.query ?? null, added: null });
  };
  const ownViews = useOwnViews(
    views,
    {
      query: {
        savedViewId: openView?.id ?? null,
        text: query,
        filters: [],
        sort: null,
        columns: [],
        cursor: null,
        before: null,
        limit: 0,
        selectedId: null,
        dialog: null,
      },
      selectView,
    },
    viewActions,
  );
  /**
   * A view keeps the search. "Last 7 days" would have to be kept as the day it
   * was seven days ago, which is not what its name says, so with it chosen no
   * view can be saved.
   */
  const canKeep = added === '';

  const startNew = () => {
    setDraftError(null);
    setDraft({ id: null, from: '', to: '' });
  };
  const edit = ({ id, path: from, target: to }: RedirectDto) => {
    setDraftError(null);
    setDraft({ id, seen: { from, to }, from, to });
  };

  const saveDraft = () =>
    startTransition(async () => {
      if (!draft) return;
      setDraftError(null);
      const input = { from: draft.from, to: draft.to };
      const result = draft.id
        ? await updateRedirect(handle, draft.id, { ...input, seen: draft.seen ?? input })
        : await createRedirect(handle, input);
      // In the dialog, beside the fields that have to change.
      if (!result.ok) return setDraftError(explain(result));
      setDraft(null);
      toast(t('redirect.saved'));
    });

  const remove = () =>
    startTransition(async () => {
      const result = await deleteRedirects(handle, removing ?? []);
      setRemoving(null);
      if (!result.ok) return setError(explain(result));
      selection.clearSelection();
      toast(t(`redirect.deleted.${removing?.length === 1 ? 'one' : 'many'}`));
    });

  // The page asks for the newest first when nobody chose.
  const order = sort ?? { field: 'createdAt', direction: 'desc' };
  const headings = [
    { id: 'path', title: t('redirect.table.from'), sortable: true },
    { id: 'target', title: t('redirect.table.to') },
    { id: 'kind', title: t('redirect.table.kind') },
    { id: 'createdAt', title: t('redirect.filter.added'), sortable: true },
  ];

  const automatic = redirects.filter((redirect) => redirect.createdBySystem).length;

  return (
    <Page
      title={t('redirect.page.title')}
      fullWidth
      backAction={{ content: t('nav.store.menus'), url: `/store/${handle}/content/menus` }}
      subtitle={t('redirect.page.subtitle')}
      primaryAction={{
        content: t('redirect.form.submit'),
        onAction: startNew,
      }}
      secondaryActions={[
        { content: t('redirect.export'), onAction: () => setExporting(true), disabled: redirects.length === 0 },
        {
          content: t('redirect.import.open'),
          onAction: () => setImporting(true),
        },
      ]}
    >
      <BlockStack gap="400">
        {ownViews.dialog}
        {error ? (
          <Banner tone="critical" onDismiss={() => setError(null)}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        {redirects.length === 0 && query === '' && added === '' && !openView ? (
          <Card>
            <BlockStack gap="200" inlineAlign="center">
              <EmptyState heading={t('redirect.empty.heading')} description={t('redirect.empty.body')} />
              <Button variant="primary" onClick={startNew}>
                {t('redirect.form.submit')}
              </Button>
            </BlockStack>
          </Card>
        ) : (
          <BlockStack gap="200">
            {stale.length > 0 ? (
              /**
               * Above the table, because a merchant who has not scrolled has
               * not seen the badges — and the point of this report is that
               * nobody was looking.
               */
              <Banner tone="warning" title={t('redirect.stale.bannerTitle')}>
                <Text as="p">
                  {/* One and many are two keys, not one string with a count in
                      it — the lesson `list.selected.one` cost a batch. */}
                  {t(stale.length === 1 ? 'redirect.stale.bannerOne' : 'redirect.stale.bannerMany', {
                    count: stale.length,
                  })}
                </Text>
              </Banner>
            ) : null}

            {automatic > 0 ? (
              <Text as="p" tone="subdued" variant="bodySm">
                {t(automatic === 1 ? 'redirect.automatic.one' : 'redirect.automatic.many', {
                  count: automatic,
                })}
              </Text>
            ) : null}

            <Card padding="0">
              <IndexFilters
                tabs={[
                  { id: 'all', content: t('redirect.view.all') },
                  ...views.map((view) => ({ id: view.id, content: view.name, actions: ownViews.actionsFor(view) })),
                ]}
                selected={openView ? views.indexOf(openView) + 1 : 0}
                onSelect={(index) => selectView(views[index - 1]?.id ?? null)}
                onCreateView={canKeep ? ownViews.onCreateView : undefined}
                onSaveView={canKeep ? ownViews.onSaveView : undefined}
                narrowed={query !== (openView?.query ?? '') || added !== ''}
                onCancel={() => selectView(openView?.id ?? null)}
                queryValue={query}
                queryPlaceholder={t('redirect.search.placeholder')}
                onQueryChange={(value) => go({ query: value.trim() })}
                filterChoices={[
                  {
                    key: 'added',
                    label: t('redirect.filter.added'),
                    options: ADDED_WITHIN.map((value) => ({ value, label: t(`redirect.added.${value}`) })),
                    onSelect: (value) => go({ added: value }),
                  },
                ]}
                appliedFilters={
                  added === ''
                    ? []
                    : [
                        {
                          key: 'added',
                          choiceKey: 'added',
                          value: added,
                          label: t('kit.about', {
                            name: t('redirect.filter.added'),
                            value: t(`redirect.added.${added}`),
                          }),
                          onRemove: () => go({ added: null }),
                        },
                      ]
                }
                sort={{
                  options: headings.filter(({ sortable }) => sortable).map(({ id, title }) => ({ id, label: title })),
                  selected: order.field,
                  direction: order.direction,
                  inHeads: true,
                  onChange: (field, direction) => go({ order: serializeSort({ field, direction }) }),
                  onReset: sort ? () => go({ order: null }) : undefined,
                }}
                columns={{
                  columns: headings.map(({ id, title }, at) => ({ id, title, fixed: at === 0 })),
                  selected: columns,
                  onChange: (next) => go({ [LIST_QUERY_PARAMS.columns]: next.join(',') }),
                }}
                loading={pending}
              />
              <IndexTable
                /**
                 * The resource's own name, which a screen reader says on
                 * arrival — "15 redirections" — and which the select-all
                 * checkbox interpolates (`kit.selectAll`, **B73-004**).
                 */
                resourceName={{
                  singular: t('redirect.resource.singular'),
                  plural: t('redirect.resource.plural'),
                }}
                itemCount={redirects.length}
                total={pageInfo?.totalCount === undefined ? undefined : String(pageInfo.totalCount)}
                selectedItemsCount={selection.selectedResources.length}
                onSelectionChange={selection.handleSelectionChange}
                promotedBulkActions={[
                  {
                    content: t('redirect.bulk.delete'),
                    destructive: true,
                    onAction: () => setRemoving(selection.selectedResources),
                  },
                ]}
                emptyState={
                  <EmptyState heading={t('redirect.none.heading')} description={t('redirect.none.body')} />
                }
                headings={headings.map((heading, at) => ({
                  ...heading,
                  hidden: at > 0 && !columnIsVisible(heading.id, columns),
                  sorted: sortDirectionFor(heading.id, order),
                  onSort: () => go({ order: serializeSort(nextSort(order, heading.id)) }),
                }))}
              >
                {redirects.map((redirect, index) => (
                  <IndexTable.Row
                    id={redirect.id}
                    key={redirect.id}
                    position={index}
                    selected={selection.selectedResources.includes(redirect.id)}
                    accessibilityLabel={redirect.path}
                    onClick={pending ? undefined : () => edit(redirect)}
                  >
                    <IndexTable.Cell asHeader>
                      <Button
                        variant="tertiary"
                        size="slim"
                        textAlign="left"
                        disabled={pending}
                        accessibilityLabel={t('redirect.row.open', { path: redirect.path })}
                      >
                        {redirect.path}
                      </Button>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <BlockStack gap="50">
                        <Text as="span" tone="subdued">
                          {redirect.target}
                        </Text>
                        {/**
                          * Under the target, not in a column of its own.
                          *
                          * The finding is ABOUT this value — the reason it is
                          * worth reading is that this is where a visitor ends
                          * up — and a separate column would make an empty cell
                          * on every healthy row to carry a rare one.
                          */}
                        {/^https?:/i.test(redirect.target) ? (
                          // Said in words: a visitor leaves the store here.
                          <span>
                            <Badge tone="info">{t('redirect.badge.external')}</Badge>
                          </span>
                        ) : null}
                        {brokenById.has(redirect.id) ? (
                          <span>
                            <Badge tone="warning">{t('redirect.badge.targetMissing')}</Badge>{' '}
                            <Text as="span" tone="subdued" variant="bodySm">
                              {t(brokenById.get(redirect.id) as string)}
                            </Text>
                          </span>
                        ) : null}
                      </BlockStack>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      {/**
                        * The answer to "I never set this up".
                        */}
                      {redirect.createdBySystem ? (
                        <Badge tone="info">{t('redirect.badge.automatic')}</Badge>
                      ) : (
                        <Badge>{t('redirect.badge.manual')}</Badge>
                      )}
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      {when(redirect.createdAt) || '—'}
                    </IndexTable.Cell>
                  </IndexTable.Row>
                ))}
              </IndexTable>
            </Card>
            {pageInfo?.hasNextPage || pageInfo?.hasPreviousPage ? (
              <Pagination
                hasPrevious={pageInfo.hasPreviousPage}
                hasNext={pageInfo.hasNextPage}
                onPrevious={() => go({ before: pageInfo.startCursor })}
                onNext={() => go({ after: pageInfo.endCursor })}
              />
            ) : null}
          </BlockStack>
        )}
      </BlockStack>

      <Modal
        open={draft !== null}
        title={t(draft?.id ? 'redirect.edit.heading' : 'redirect.form.heading')}
        // Cancel is an answer. Escape and a click beside the dialog may be a slip.
        onClose={() => leave(() => setDraft(null))}
        secondaryAction={{ content: t('redirect.cancel'), onAction: () => setDraft(null) }}
        primaryAction={{
          content: t('redirect.edit.submit'),
          loading: pending,
          disabled: pending || !draft?.from.trim() || !draft.to.trim(),
          onAction: saveDraft,
        }}
      >
        <BlockStack gap="300">
          {draftError ? (
            <Banner tone="critical">
              <Text as="p">{draftError}</Text>
            </Banner>
          ) : null}
          <Text as="p" tone="subdued" variant="bodySm">
            {t('redirect.form.help')}
          </Text>
          {/* The examples stay paths in every language: they are samples of the
              merchant's own address space, not words (**B67-003**). */}
          <TextField
            label={t('redirect.form.from')}
            autoComplete="off"
            placeholder="/pages/summer-sale"
            value={draft?.from ?? ''}
            onChange={(from) => setDraft((current) => (current ? { ...current, from } : current))}
          />
          <TextField
            label={t('redirect.form.to')}
            autoComplete="off"
            placeholder="/collections/sale"
            value={draft?.to ?? ''}
            onChange={(to) => setDraft((current) => (current ? { ...current, to } : current))}
          />
        </BlockStack>
      </Modal>

      {importing ? <RedirectImport handle={handle} explain={explain} onClose={() => setImporting(false)} /> : null}
      {exporting ? (
        <RedirectExport
          page={redirects.map((redirect) => redirect.id)}
          selected={selection.selectedResources}
          explain={explain}
          onClose={() => setExporting(false)}
        />
      ) : null}

      <Modal
        open={removing !== null}
        destructive
        title={t(removing?.length === 1 ? 'redirect.delete.one' : 'redirect.delete.many', {
          count: removing?.length ?? 0,
        })}
        onClose={() => setRemoving(null)}
        secondaryAction={{ content: t('redirect.cancel'), onAction: () => setRemoving(null) }}
        primaryAction={{
          content: t('redirect.row.delete'),
          loading: pending,
          disabled: pending,
          onAction: remove,
        }}
      >
        <Text as="p">{t('redirect.delete.body')}</Text>
      </Modal>
    </Page>
  );
}
