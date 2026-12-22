'use client';

/**
 * Web · components/PageEditor.tsx
 * One page: its title, its content, its address, and whether it is live.
 *
 * Visibility is a separate control from Save, because publishing is a separate
 * operation on the service. A merchant editing a typo on a live page must not
 * have to think about whether saving will change who can see it.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  InlineStack,
  Layout,
  Page,
  RichTextEditor,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import {
  duplicatePage,
  restorePageRevision,
  savePage,
  schedulePage,
  setPageStatus,
  readPageTranslations,
  savePageTranslations,
} from '../app/actions/content';

/** What `datetime-local` expects: local wall-clock, no zone, to the minute. */
function toLocalInput(at: Date): string {
  const local = new Date(at.getTime() - at.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
import { PageSeoPanel } from './PageSeoPanel';
import { TranslationsEditorPanel } from './TranslationsEditorPanel';
import type { FileDto, PageDto, PageSeoDto, ProductTranslationsDto } from '../lib/types';

/** One saved version of the page's content. */
export interface PageRevisionEntry {
  readonly id: string;
  readonly pageVersion: number;
  readonly title: string;
  readonly body: string;
  readonly authorName: string | null;
  readonly reason: 'saved' | 'restored';
  readonly restoredFromVersion: number | null;
  readonly createdAt: string;
}

export interface PageHistoryEntry {
  readonly id: string;
  readonly message: string;
  readonly at: string;
  readonly changes: readonly { field: string }[];
}

export function PageEditor({
  handle,
  page,
  /**
   * The store's images, for inserting into the body.
   *
   * Passed in rather than fetched here so this stays a form. Empty when the
   * media library is not installed or holds nothing, and the control says so
   * instead of opening an empty picker.
   */
  images = [],
  seo,
  translations,
  /**
   * What the toolkit recorded about this page. Empty for a page created before
   * anything read the timeline back, which the panel states plainly.
   */
  history = [],
  /**
   * The page's saved versions. Empty for a page whose every edit predates the
   * versions table, which the panel says rather than showing an empty card.
   */
  revisions = [],
}: {
  handle: string;
  page: PageDto;
  images?: readonly FileDto[];
  history?: readonly PageHistoryEntry[];
  revisions?: readonly PageRevisionEntry[];
  /**
   * The page's search listing. Absent only if the read failed — the editor
   * still opens, because a merchant fixing a typo should not be blocked by the
   * SEO panel being unavailable.
   */
  seo?: PageSeoDto;
  /**
   * The store's languages and this page's text in the first of them
   * (**B54-005**), or null when they could not be read.
   *
   * Absent rather than blank, for the reason `seo` is: a panel a merchant can
   * type into and cannot save is the shape B41-005 named.
   */
  translations?: ProductTranslationsDto | null;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [title, setTitle] = useState(page.title);
  const [body, setBody] = useState(page.body);
  const [slug, setSlug] = useState(page.handle);
  const [error, setError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const [conflict, setConflict] = useState(false);
  const [pending, startTransition] = useTransition();
  const [picking, setPicking] = useState(false);
  /** Which version is expanded for a look before anybody restores it. */
  const [previewing, setPreviewing] = useState<string | null>(null);
  /**
   * The picker's own value, in the browser's zone — `datetime-local` has no
   * offset, so it is converted to an instant on the way out and never stored
   * half-converted.
   */
  const [schedule, setSchedule] = useState(
    page.scheduledAt ? toLocalInput(new Date(page.scheduledAt)) : '',
  );

  const saveSchedule = (at: string | null) =>
    startTransition(async () => {
      const result = await schedulePage(handle, page.id, page.version, at);
      if (result.ok) setSchedule(at ? toLocalInput(new Date(at)) : '');
      report(result);
    });

  const restore = (revisionId: string) =>
    startTransition(async () => {
      const result = await restorePageRevision(handle, page.id, revisionId);
      if (result.ok && result.data) {
        // The editor holds its own copy of the fields; without this the screen
        // would report a successful restore and go on showing the old text.
        setTitle(result.data.title);
        setBody(result.data.body);
      }
      report(result);
    });

  const dirty = title !== page.title || body !== page.body || slug !== page.handle;

  const report = (result: { ok: boolean; error?: string; conflict?: boolean }) => {
    if (result.ok) {
      setError(null);
      setConflict(false);
      router.refresh();
      return;
    }
    setError(result.error ?? t('page.error.save'));
    setConflict(Boolean(result.conflict));
  };

  const save = () =>
    startTransition(async () => {
      const result = await savePage(handle, page.id, page.version, { title, body, handle: slug });
      /**
       * What the platform took out of the body, said out loud.
       *
       * The theme renders this content unescaped, so a script or an embed
       * cannot be kept — but a merchant whose paste came back shorter will
       * assume the save failed unless somebody tells them.
       */
      setRemoved(result.ok ? ((result.data as { removedFromBody?: readonly string[] })?.removedFromBody ?? []) : []);
      report(result);
    });

  /**
   * Duplicating goes straight to the copy.
   *
   * The alternative — staying here with a toast — leaves the merchant looking
   * at the original wondering which page the next edit lands on. The copy is
   * the thing they made; it should be the thing on screen.
   */
  const duplicate = () =>
    startTransition(async () => {
      const result = await duplicatePage(handle, page.id);
      if (!result.ok || !result.data) {
        setError(result.error ?? t('page.error.duplicate'));
        return;
      }
      router.push(`/store/${handle}/pages/${result.data.id}`);
    });

  const toggleVisibility = () =>
    startTransition(async () => {
      report(
        await setPageStatus(
          handle,
          page.id,
          page.version,
          page.status === 'published' ? 'draft' : 'published',
        ),
      );
    });

  return (
    <Page
      title={page.title || t('page.untitled')}
      titleMetadata={
        <Badge tone={page.status === 'published' ? 'success' : 'info'}>
          {t(`pages.status.${page.status}`)}
        </Badge>
      }
      backAction={{ content: t('pages.title'), onAction: () => router.push(`/store/${handle}/pages`) }}
      primaryAction={{ content: t('page.save'), disabled: !dirty, loading: pending, onAction: save }}
      secondaryActions={[
        /**
         * Only for a page that is actually live.
         *
         * A "View" that opens a 404 because the page is still a draft teaches
         * merchants not to trust the link, and there is no honest URL to offer
         * — an unpublished page is not there.
         */
        ...(page.previewUrl
          ? [{ content: t('page.viewOnStore'), url: page.previewUrl, external: true } as const]
          : []),
        { content: t('page.duplicate'), loading: pending, onAction: duplicate } as const,
      ]}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {removed.length > 0 ? (
              <Banner
                tone="warning"
                title={t('page.sanitised.title')}
                onDismiss={() => setRemoved([])}
              >
                <Text as="p">
                  {t('page.sanitised.body', { removed: removed.join(', ') })}
                </Text>
              </Banner>
            ) : null}

            {error ? (
              <Banner
                tone={conflict ? 'warning' : 'critical'}
                title={conflict ? t('page.error.conflict') : t('page.error.save')}
              >
                <Text as="p">{error}</Text>
                {conflict ? (
                  <Box paddingBlockStart="200">
                    <Button onClick={() => router.refresh()}>{t('page.reload')}</Button>
                  </Box>
                ) : null}
              </Banner>
            ) : null}

            <Card>
              <Box padding="400">
                <BlockStack gap="400">
                  <TextField
                    label={t('page.field.title')}
                    value={title}
                    autoComplete="off"
                    onChange={setTitle}
                    disabled={pending}
                  />
                  <BlockStack gap="200">
                    {/**
                      * The markup itself, with buttons that insert exactly what
                      * gets stored — see `RichTextEditor` for why this is not a
                      * contentEditable surface.
                      */}
                    <RichTextEditor
                      label={t('page.field.content')}
                      value={body}
                      onChange={setBody}
                      disabled={pending}
                      helpText={t('page.field.content.help')}
                    />

                    {/**
                      * Upload once, use anywhere: the point of a media library
                      * is that a picture reaches a page without anyone copying
                      * a URL by hand. The button says how many are available,
                      * because opening a picker to find it empty is worse than
                      * being told.
                      */}
                    <InlineStack gap="200" blockAlign="center">
                      <Button
                        size="slim"
                        disabled={pending || images.length === 0}
                        onClick={() => setPicking((open) => !open)}
                      >
                        {picking ? t('page.images.close') : t('page.images.insert')}
                      </Button>
                      <Text as="span" tone="subdued" variant="bodySm">
                        {images.length === 0
                          ? t('page.images.empty')
                          : `${images.length} image${images.length === 1 ? '' : 's'} in this store's files`}
                      </Text>
                    </InlineStack>

                    {picking ? (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
                          gap: 8,
                          maxHeight: 280,
                          overflowY: 'auto',
                          padding: 8,
                          border: '1px solid var(--df-border)',
                          borderRadius: 8,
                        }}
                      >
                        {images.map((image) => (
                          <button
                            key={image.id}
                            type="button"
                            data-picker-file={image.id}
                            title={image.name}
                            style={{
                              padding: 0,
                              border: '1px solid var(--df-border)',
                              borderRadius: 6,
                              background: 'var(--df-surface)',
                              cursor: 'pointer',
                              overflow: 'hidden',
                              aspectRatio: '1 / 1',
                            }}
                            onClick={() => {
                              /**
                               * Alt text comes from the file, so a picture
                               * described once is described everywhere it is
                               * used — which is the difference between a media
                               * library and a folder.
                               */
                              const alt = (image.alt || image.name).replace(/"/g, '&quot;');
                              setBody(
                                `${body}${body.endsWith('\n') || body === '' ? '' : '\n'}<img src="${image.url}" alt="${alt}">\n`,
                              );
                              setPicking(false);
                            }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={image.url}
                              alt={image.alt || image.name}
                              loading="lazy"
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </BlockStack>
                </BlockStack>
              </Box>
            </Card>
          </BlockStack>
        </Layout.Section>

        <Layout.Section variant="oneThird">
          <BlockStack gap="400">
            {/* The search listing sits beside the body, which is where the job
                actually happens: you write the page, then decide how it reads
                in a result. */}
            {seo ? <PageSeoPanel handle={handle} pageId={page.id} seo={seo} /> : null}
            {/**
              * This page in the store's other languages (**B54-005**).
              *
              * Beside the search listing, which is where the job happens: you
              * write the page, decide how it reads in a result, and say it
              * again in the other language you sell in. The API has served
              * this since Batch 54 and no screen could reach it.
              */}
            {translations ? (
              <TranslationsEditorPanel
                translations={translations}
                emptyKey="page.translations.none"
                labelFor={(field) => t(`page.field.${field}`)}
                read={(locale) => readPageTranslations(page.id, locale)}
                save={(locale, values) => savePageTranslations(handle, page.id, locale, values)}
              />
            ) : null}
            <Card>
              <Box padding="400">
                <BlockStack gap="300">
                  <Text as="h2" variant="headingSm">{t('page.visibility.title')}</Text>
                  <InlineStack gap="200" blockAlign="center">
                    <Badge tone={page.status === 'published' ? 'success' : 'info'}>
                      {page.status === 'published' ? t('page.visibility.visible') : t('page.visibility.hidden')}
                    </Badge>
                    <Button size="slim" loading={pending} onClick={toggleVisibility}>
                      {page.status === 'published' ? t('page.visibility.unpublish') : t('page.visibility.publish')}
                    </Button>
                  </InlineStack>
                  {page.publishedAt ? (
                    <Text as="p" tone="subdued" variant="bodySm">
                      {/* The first publication date, kept across republishes. */}
                      {t('page.visibility.firstPublished', { date: new Date(page.publishedAt).toLocaleDateString() })}
                    </Text>
                  ) : null}
                  {page.status === 'published' ? null : (
                    <BlockStack gap="200">
                      {/*
                        * A real picker now, because something acts on it. Batch 16
                        * refused to draw one and said so: `publishedAt` was stamped
                        * on publish and nothing compared a date to now, so a picker
                        * would have published immediately while reading as though it
                        * had not. The platform's scheduler — declared in the manifest
                        * contract from the beginning and never built — now runs every
                        * minute and publishes what is due.
                        */}
                      <TextField
                        label={t('page.schedule.label')}
                        type="datetime-local"
                        value={schedule}
                        autoComplete="off"
                        disabled={pending}
                        onChange={setSchedule}
                        helpText={
                          page.scheduledAt
                            ? t('page.schedule.set', { date: new Date(page.scheduledAt).toLocaleString() })
                            : t('page.schedule.empty')
                        }
                      />
                      <InlineStack gap="200">
                        <Button
                          size="slim"
                          loading={pending}
                          disabled={schedule === ''}
                          onClick={() => saveSchedule(new Date(schedule).toISOString())}
                        >
                          {t('page.schedule.action')}
                          </Button>
                        {page.scheduledAt ? (
                          <Button size="slim" loading={pending} onClick={() => saveSchedule(null)}>
                            {t('page.schedule.cancel')}
                            </Button>
                        ) : null}
                      </InlineStack>
                    </BlockStack>
                  )}
                  <Text as="p" tone="subdued" variant="bodySm">
                    {/**
                      * Templates are stored on the page and the storefront does
                      * not read them yet, so there is no picker here. A dropdown
                      * that saves a value nothing renders is the dead control
                      * R5 is about — this says so instead.
                      */}
                    {t('page.template.note')}
                  </Text>
                </BlockStack>
              </Box>
            </Card>

            <Card>
              <Box padding="400">
                <BlockStack gap="300">
                  <Text as="h2" variant="headingSm">{t('page.versions.title')}</Text>
                  {revisions.length === 0 ? (
                    <Text as="p" tone="subdued" variant="bodySm">
                      {t('page.versions.empty')}
                    </Text>
                  ) : (
                    <BlockStack gap="300">
                      {revisions.map((revision) => (
                        <BlockStack gap="100" key={revision.id}>
                          <InlineStack gap="200" blockAlign="center">
                            <Text as="span" variant="bodySm">
                              {t('page.versions.version', { number: revision.pageVersion })}
                            </Text>
                            {revision.pageVersion === page.version ? (
                              <Badge tone="success">{t('page.versions.current')}</Badge>
                            ) : null}
                            {revision.reason === 'restored' ? (
                              <Badge tone="info">{t('page.versions.restoredFrom', { version: revision.restoredFromVersion ?? '?' })}</Badge>
                            ) : null}
                          </InlineStack>
                          <Text as="p" tone="subdued" variant="bodySm">
                            {new Date(revision.createdAt).toLocaleString()}
                            {revision.authorName ? ` · ${revision.authorName}` : ''}
                          </Text>
                          <InlineStack gap="200">
                            <Button
                              size="slim"
                              onClick={() =>
                                setPreviewing(previewing === revision.id ? null : revision.id)
                              }
                            >
                              {previewing === revision.id ? t('page.versions.hide') : t('page.versions.preview')}
                            </Button>
                            {revision.pageVersion === page.version ? null : (
                              <Button size="slim" loading={pending} onClick={() => restore(revision.id)}>
                                {t('page.versions.restore')}
                                </Button>
                            )}
                          </InlineStack>
                          {previewing === revision.id ? (
                            <Box padding="200">
                              {/*
                                * The stored markup, shown as markup.
                                *
                                * Deliberately not rendered as HTML here. This is
                                * the text being restored, and a merchant deciding
                                * between two versions needs to see the difference
                                * — rendering it would hide exactly the markup
                                * changes they are choosing between.
                                */}
                              <Text as="p" variant="bodySm">{revision.title}</Text>
                              <pre
                                style={{
                                  whiteSpace: 'pre-wrap',
                                  wordBreak: 'break-word',
                                  fontSize: 12,
                                  margin: 0,
                                }}
                              >
                                {revision.body === '' ? t('page.versions.empty.body') : revision.body}
                              </pre>
                            </Box>
                          ) : null}
                        </BlockStack>
                      ))}
                    </BlockStack>
                  )}
                  <Text as="p" tone="subdued" variant="bodySm">
                    {/*
                      * What a restore does NOT touch, said before it is pressed.
                      * A merchant restoring last week's wording must not discover
                      * afterwards that the page's address moved with it.
                      */}
                    Restoring brings back the title and body only — the page keeps its
                    web address and stays {page.status === 'published' ? 'visible' : 'hidden'}.
                    The version you leave is kept, so you can go back again.
                  </Text>
                </BlockStack>
              </Box>
            </Card>

            <Card>
              <Box padding="400">
                <BlockStack gap="300">
                  <Text as="h2" variant="headingSm">{t('page.history.title')}</Text>
                  {history.length === 0 ? (
                    <Text as="p" tone="subdued" variant="bodySm">
                      {t('page.history.empty')}
                    </Text>
                  ) : (
                    <BlockStack gap="200">
                      {history.map((entry) => (
                        <BlockStack gap="50" key={entry.id}>
                          <Text as="p" variant="bodySm">{entry.message}</Text>
                          <Text as="p" tone="subdued" variant="bodySm">
                            {new Date(entry.at).toLocaleString()}
                            {entry.changes.length > 0
                              ? ` · ${entry.changes.map((change) => change.field).join(', ')}`
                              : ''}
                          </Text>
                        </BlockStack>
                      ))}
                    </BlockStack>
                  )}
                  <Text as="p" tone="subdued" variant="bodySm">
                    {/*
                      * The distinction this whole panel turns on. The timeline
                      * records THAT a page changed and which fields moved; it
                      * does not keep the body as it was. So there is nothing to
                      * restore to, and a "Restore" button beside these rows
                      * would be the dead control R5 exists to catch.
                      */}
                    {t('page.history.note')}
                  </Text>
                </BlockStack>
              </Box>
            </Card>

            <Card>
              <Box padding="400">
                <BlockStack gap="300">
                  <Text as="h2" variant="headingSm">{t('page.seo.title')}</Text>
                  <TextField
                    label={t('page.field.handle')}
                    prefix="/pages/"
                    value={slug}
                    autoComplete="off"
                    onChange={setSlug}
                    disabled={pending}
                    /**
                     * This used to say the change "breaks existing links". It
                     * no longer does — a rename records a redirect — and a
                     * warning that is no longer true is worse than none: it
                     * stops merchants doing something safe.
                     */
                    helpText={t('page.field.handle.help')}
                  />
                </BlockStack>
              </Box>
            </Card>
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
