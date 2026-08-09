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
} from '@deservefirst/ui';

import { duplicatePage, savePage, setPageStatus } from '../app/actions/content';
import { PageSeoPanel } from './PageSeoPanel';
import type { FileDto, PageDto, PageSeoDto } from '../lib/types';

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
  /**
   * What the toolkit recorded about this page. Empty for a page created before
   * anything read the timeline back, which the panel states plainly.
   */
  history = [],
}: {
  handle: string;
  page: PageDto;
  images?: readonly FileDto[];
  history?: readonly PageHistoryEntry[];
  /**
   * The page's search listing. Absent only if the read failed — the editor
   * still opens, because a merchant fixing a typo should not be blocked by the
   * SEO panel being unavailable.
   */
  seo?: PageSeoDto;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(page.title);
  const [body, setBody] = useState(page.body);
  const [slug, setSlug] = useState(page.handle);
  const [error, setError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const [conflict, setConflict] = useState(false);
  const [pending, startTransition] = useTransition();
  const [picking, setPicking] = useState(false);

  const dirty = title !== page.title || body !== page.body || slug !== page.handle;

  const report = (result: { ok: boolean; error?: string; conflict?: boolean }) => {
    if (result.ok) {
      setError(null);
      setConflict(false);
      router.refresh();
      return;
    }
    setError(result.error ?? 'Could not save');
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
        setError(result.error ?? 'Could not duplicate this page');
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
      title={page.title || 'Untitled page'}
      titleMetadata={
        <Badge tone={page.status === 'published' ? 'success' : 'info'}>{page.status}</Badge>
      }
      backAction={{ content: 'Pages', onAction: () => router.push(`/store/${handle}/pages`) }}
      primaryAction={{ content: 'Save', disabled: !dirty, loading: pending, onAction: save }}
      secondaryActions={[
        /**
         * Only for a page that is actually live.
         *
         * A "View" that opens a 404 because the page is still a draft teaches
         * merchants not to trust the link, and there is no honest URL to offer
         * — an unpublished page is not there.
         */
        ...(page.previewUrl
          ? [{ content: 'View on your store', url: page.previewUrl, external: true } as const]
          : []),
        { content: 'Duplicate', loading: pending, onAction: duplicate } as const,
      ]}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {removed.length > 0 ? (
              <Banner
                tone="warning"
                title="Some markup was removed"
                onDismiss={() => setRemoved([])}
              >
                <Text as="p">
                  Saved, without {removed.join(', ')}. A page body is rendered on your
                  storefront as-is, so scripts, embeds and event handlers cannot be stored.
                </Text>
              </Banner>
            ) : null}

            {error ? (
              <Banner
                tone={conflict ? 'warning' : 'critical'}
                title={conflict ? 'Someone else changed this page' : 'Could not save'}
              >
                <Text as="p">{error}</Text>
                {conflict ? (
                  <Box paddingBlockStart="200">
                    <Button onClick={() => router.refresh()}>Reload</Button>
                  </Box>
                ) : null}
              </Banner>
            ) : null}

            <Card>
              <Box padding="400">
                <BlockStack gap="400">
                  <TextField
                    label="Title"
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
                      label="Content"
                      value={body}
                      onChange={setBody}
                      disabled={pending}
                      helpText="A published page cannot be empty. Formatting is stored as HTML."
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
                        {picking ? 'Close image picker' : 'Insert image'}
                      </Button>
                      <Text as="span" tone="subdued" variant="bodySm">
                        {images.length === 0
                          ? 'Upload an image in Content → Files to insert one here.'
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
            <Card>
              <Box padding="400">
                <BlockStack gap="300">
                  <Text as="h2" variant="headingSm">Visibility</Text>
                  <InlineStack gap="200" blockAlign="center">
                    <Badge tone={page.status === 'published' ? 'success' : 'info'}>
                      {page.status === 'published' ? 'Visible' : 'Hidden'}
                    </Badge>
                    <Button size="slim" loading={pending} onClick={toggleVisibility}>
                      {page.status === 'published' ? 'Unpublish' : 'Publish'}
                    </Button>
                  </InlineStack>
                  {page.publishedAt ? (
                    <Text as="p" tone="subdued" variant="bodySm">
                      {/* The first publication date, kept across republishes. */}
                      First published {new Date(page.publishedAt).toLocaleDateString()}
                    </Text>
                  ) : null}
                  <Text as="p" tone="subdued" variant="bodySm">
                    {/*
                      * Publishing is a status, not a date the storefront waits
                      * for: the theme asks whether a page is published and
                      * nothing compares the date to now. A date picker here
                      * would publish immediately and read as if it had not —
                      * the worst kind of dead control, because a merchant would
                      * only find out from a shopper.
                      */}
                    Publishing happens the moment you press Publish. Choosing a future
                    date is not part of this install.
                  </Text>
                  <Text as="p" tone="subdued" variant="bodySm">
                    {/**
                      * Templates are stored on the page and the storefront does
                      * not read them yet, so there is no picker here. A dropdown
                      * that saves a value nothing renders is the dead control
                      * R5 is about — this says so instead.
                      */}
                    Every page uses the theme&rsquo;s default template. Choosing a
                    different one is not part of this install.
                  </Text>
                </BlockStack>
              </Box>
            </Card>

            <Card>
              <Box padding="400">
                <BlockStack gap="300">
                  <Text as="h2" variant="headingSm">History</Text>
                  {history.length === 0 ? (
                    <Text as="p" tone="subdued" variant="bodySm">
                      Nothing recorded yet. Edits made from now on are listed here.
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
                    This is a record of edits, not saved versions — earlier wording
                    is not kept, so a past state cannot be restored.
                  </Text>
                </BlockStack>
              </Box>
            </Card>

            <Card>
              <Box padding="400">
                <BlockStack gap="300">
                  <Text as="h2" variant="headingSm">Search engine listing</Text>
                  <TextField
                    label="URL handle"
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
                    helpText="Old links keep working: renaming adds a redirect, listed under Online Store → URL redirects."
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
