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
  IndexFilters,
  IndexTable,
  InlineStack,
  Modal,
  Page,
  Pagination,
  EmptySearchResult,
  Text,
  TextField,
  useIndexResourceState,
  useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { deleteRedirects, exportRedirects, updateRedirect } from '../app/actions/redirect-editing';
import { fitsInAction } from '../lib/action-limit';
import { createRedirect, importRedirects } from '../app/actions/redirects';
import type { RedirectImportReportDto } from '../lib/types';
import { useLeave, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

/**
 * A translated sentence with some of its values still in `<code>`.
 *
 * The import's help text names two CSV column names, and they were `<code>`
 * elements sitting inside an English sentence — so keying the sentence would
 * have meant either losing the styling or hard-coding where the names fall,
 * which is exactly the word-order assumption a template literal makes
 * (**B73-004**). The catalogue decides where they go; this walks the rendered
 * string and re-wraps them wherever French put them.
 *
 * The names themselves are never translated: `from` and `to` are what the
 * merchant's file must literally contain.
 */
function withCode(sentence: string, values: readonly string[]): ReactNode[] {
  // pattern-from: column names written in this file, escaped.
  const pattern = new RegExp(`(${values.map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');

  return sentence.split(pattern).map((part, index) =>
    values.includes(part) ? <code key={`${part}-${index}`}>{part}</code> : part,
  );
}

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
  pageInfo,
}: RedirectListProps) {
  const t = useTranslate();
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
  const [search, setSearch] = useState(query);
  const [map, setMap] = useState('');
  const [mapReport, setMapReport] = useState<RedirectImportReportDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork((sentence) => {
    // Beside the fields when a dialog is open, on the page when it is not.
    if (draft || importing) return setDraftError(sentence);
    setRemoving(null);
    setError(sentence);
  });
  const opened = redirects.find((redirect) => redirect.id === draft?.id);
  useUnsavedChanges(
    map.trim() !== '' ||
      (draft !== null &&
        (draft.from !== (draft.seen?.from ?? opened?.path ?? '') ||
          draft.to !== (draft.seen?.to ?? opened?.target ?? ''))),
  );
  const leave = useLeave();
  const file = useRef<HTMLInputElement>(null);
  const selection = useIndexResourceState(redirects);

  const go = (next: Readonly<Record<string, string | null>>) => {
    const params = new URLSearchParams();
    if (query !== '') params.set('query', query);
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const text = params.toString();
    router.push(`/store/${handle}/redirects${text === '' ? '' : `?${text}`}`);
  };

  // Settles before it asks: one navigation per pause, not one per letter.
  useEffect(() => {
    if (search.trim() === query) return;
    const timer = setTimeout(() => go({ query: search.trim() }), 300);
    return () => clearTimeout(timer);
    // `go` reads only `query` and `handle`, which are listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, query, handle]);

  const saveDraft = () =>
    startTransition(async () => {
      if (!draft) return;
      setDraftError(null);
      const input = { from: draft.from, to: draft.to };
      const result = draft.id
        ? await updateRedirect(handle, draft.id, { ...input, seen: draft.seen ?? input })
        : await createRedirect(handle, input);
      if (result.ok) setDraft(null);
      // In the dialog, beside the fields that have to change.
      else setDraftError(explain(result));
    });

  const remove = () =>
    startTransition(async () => {
      const result = await deleteRedirects(handle, removing ?? []);
      setRemoving(null);
      if (result.ok) selection.clearSelection();
      else setError(explain(result));
    });

  const download = () =>
    startTransition(async () => {
      const result = await exportRedirects();
      if (!result.ok || result.csv === undefined) {
        setError(explain(result));
        return;
      }
      const url = URL.createObjectURL(new Blob([result.csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'redirects.csv';
      link.click();
      URL.revokeObjectURL(url);
    });

  /**
   * A whole map at once (**B17-009**).
   *
   * The form above takes one rule. A store being moved arrives with hundreds of
   * old addresses — collection pages, blog posts, campaign links — and typing
   * them one at a time is not a migration path, it is an afternoon. The catalog
   * import covers the products; this covers everything else.
   */
  const importMap = () =>
    startTransition(async () => {
      setDraftError(null);
      setMapReport(null);
      if (!fitsInAction(map)) {
        setDraftError(t('import.tooLarge'));
        return;
      }
      const result = await importRedirects(handle, map);
      if (!result.ok || !result.data) {
        setDraftError(explain(result));
        return;
      }
      setMapReport(result.data);
      // Cleared only on a clean run: rules that were refused are still in the
      // box for the merchant to fix, which is the whole point of the report.
      if (result.data.refused === 0) setMap('');
    });

  const automatic = redirects.filter((redirect) => redirect.createdBySystem).length;

  return (
    <Page
      title={t('redirect.page.title')}
      fullWidth
      backAction={{ content: t('nav.store.menus'), url: `/store/${handle}/content/menus` }}
      subtitle={t('redirect.page.subtitle')}
      primaryAction={{
        content: t('redirect.form.submit'),
        onAction: () => {
          setDraftError(null);
          setDraft({ id: null, from: '', to: '' });
        },
      }}
      secondaryActions={[
        { content: t('redirect.export'), onAction: download, disabled: pending },
        {
          content: t('redirect.import.open'),
          onAction: () => {
            setDraftError(null);
            setMapReport(null);
            setImporting(true);
          },
        },
      ]}
    >
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" onDismiss={() => setError(null)}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        {redirects.length === 0 && query === '' ? (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                {t('redirect.empty.heading')}
              </Text>
              <Text as="p" tone="subdued">
                {t('redirect.empty.body')}
              </Text>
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
                queryValue={search}
                queryPlaceholder={t('redirect.search.placeholder')}
                onQueryChange={setSearch}
                onQueryClear={() => setSearch('')}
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
                    content: t('redirect.row.delete'),
                    destructive: true,
                    onAction: () => setRemoving(selection.selectedResources),
                  },
                ]}
                emptyState={<EmptySearchResult title={t('redirect.search.none')} />}
                headings={[
                  { title: t('redirect.table.from') },
                  { title: t('redirect.table.to') },
                  { title: t('redirect.table.created') },
                  { title: '' },
                ]}
              >
                {redirects.map((redirect, index) => (
                  <IndexTable.Row
                    id={redirect.id}
                    key={redirect.id}
                    position={index}
                    selected={selection.selectedResources.includes(redirect.id)}
                    accessibilityLabel={redirect.path}
                  >
                    <IndexTable.Cell>
                      <Text as="span" fontWeight="medium">
                        {redirect.path}
                      </Text>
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
                          <InlineStack>
                            <Badge tone="info">{t('redirect.badge.external')}</Badge>
                          </InlineStack>
                        ) : null}
                        {brokenById.has(redirect.id) ? (
                          <InlineStack gap="100" blockAlign="center">
                            <Badge tone="warning">{t('redirect.badge.targetMissing')}</Badge>
                            <Text as="span" tone="subdued" variant="bodySm">
                              {t(brokenById.get(redirect.id) as string)}
                            </Text>
                          </InlineStack>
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
                      {/**
                        * Quiet, not filled red.
                        *
                        * A row action repeated down the table is not the
                        * screen's main act — a column of solid red buttons
                        * reads as a warning about the LIST rather than as the
                        * one thing you can do to a row. The word and the colour
                        * carry the meaning; the button gets out of the way.
                        */}
                      <InlineStack gap="100">
                        <Button
                          size="slim"
                          variant="tertiary"
                          disabled={pending}
                          onClick={() => {
                            setDraftError(null);
                            setDraft({
                              id: redirect.id,
                              seen: { from: redirect.path, to: redirect.target },
                              from: redirect.path,
                              to: redirect.target,
                            });
                          }}
                        >
                          {t('redirect.row.edit')}
                        </Button>
                        <Button
                          size="slim"
                          variant="tertiary"
                          disabled={pending}
                          onClick={() => setRemoving([redirect.id])}
                        >
                          <Text as="span" tone="critical" variant="bodySm">
                            {t('redirect.row.delete')}
                          </Text>
                        </Button>
                      </InlineStack>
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
          content: t(draft?.id ? 'redirect.edit.submit' : 'redirect.form.submit'),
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

      <Modal
        open={importing}
        title={t('redirect.import.heading')}
        onClose={() => setImporting(false)}
        secondaryAction={{ content: t('redirect.import.done'), onAction: () => setImporting(false) }}
        primaryAction={{
          content: t('redirect.import.submit'),
          loading: pending,
          disabled: pending || map.trim() === '',
          onAction: importMap,
        }}
      >
        <BlockStack gap="300">
          {draftError ? (
            <Banner tone="critical">
              <Text as="p">{draftError}</Text>
            </Banner>
          ) : null}
          <Text as="p" tone="subdued" variant="bodySm">
            {/* The two column names keep their `<code>` styling inside a
                translated sentence — see `withCode`. */}
            {withCode(
              t('redirect.import.help', { from: 'Redirect from', to: 'Redirect to' }),
              ['Redirect from', 'Redirect to'],
            )}
          </Text>
          <InlineStack>
            <Button onClick={() => file.current?.click()}>{t('redirect.import.file')}</Button>
            <input
              ref={file}
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={async (event) => {
                const chosen = event.target.files?.[0];
                // Cleared, so choosing the same corrected file again is a change.
                event.target.value = '';
                if (chosen) setMap(await chosen.text());
              }}
            />
          </InlineStack>
          <TextField
            label={t('redirect.import.label')}
            autoComplete="off"
            value={map}
            disabled={pending}
            onChange={setMap}
            multiline={5}
            placeholder={'Redirect from,Redirect to\n/old-summer-sale,/collections/sale'}
          />
            {mapReport ? (
              <Banner tone={mapReport.refused > 0 ? 'warning' : 'success'}>
                <BlockStack gap="100">
                  <Text as="p">
                    {t('redirect.import.summary', {
                      created: mapReport.created,
                      updated: mapReport.updated,
                      refused: mapReport.refused,
                    })}
                  </Text>
                  {mapReport.rows
                    .filter((row) => row.status === 'refused')
                    .map((row) => (
                      <Text key={row.line} as="p" tone="subdued" variant="bodySm">
                        {/**
                          * The line's own words and the refusal's are TWO keys,
                          * never one sentence interpolated into another: a
                          * translated sentence travelling as a `{param}` is the
                          * same hiding place as an English one (**B58-005**),
                          * and it takes French's word order away from it.
                          */}
                        {t('redirect.import.row', {
                          line: row.line,
                          from: row.from || t('redirect.import.blankPath'),
                        })}{' '}
                        {row.reason ? t(row.reason, row.params ?? {}) : t('redirect.failed')}
                      </Text>
                    ))}
                </BlockStack>
              </Banner>
            ) : null}
        </BlockStack>
      </Modal>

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
