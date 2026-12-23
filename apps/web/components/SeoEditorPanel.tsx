'use client';

/**
 * Web · components/SeoEditorPanel.tsx
 * The search listing for any entity that has one: what a search engine will
 * show, and the fields that decide it.
 *
 * **B42-003.** This was `PageSeoPanel`, the only panel of its kind, and Batch
 * 43 needed the same thing on collections and blog posts. Copying it twice
 * would have produced four panels whose blank-handling, whose counters and
 * whose preview could drift apart — and this panel's whole argument is that a
 * preview and the thing it previews must be one implementation. Two more copies
 * of the preview would have contradicted the reason it exists.
 *
 * The preview is built by the SERVER, from core's own rules, and re-read after
 * every save. A preview computed in the browser would be a second implementation
 * of the truncation and fallback rules, and the two would agree right up until
 * one of them changed — at which point the merchant is tuning against a picture
 * that is not what gets rendered.
 *
 * The warnings are advisory and the fields are not refused for length, because
 * a long title is a choice a search engine truncates rather than an error the
 * platform should block. What IS refused is a canonical URL that is not a URL.
 *
 * Saved on its own button, matching the endpoint: an edit to the body, the
 * rules or the price must not silently rewrite a description somebody tuned.
 * Layer: web.
 */

import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  Checkbox,
  InlineStack,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';
import { useState } from 'react';

import type { PageSeoDto } from '../lib/types';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

/** Core's advisory limits, shown as a counter rather than enforced. */
const TITLE_MAX = 60;
const DESCRIPTION_MAX = 160;

export interface SeoEditorFields {
  readonly title: string | null;
  readonly description: string | null;
  readonly canonicalUrl: string | null;
  readonly noIndex: boolean;
  readonly noFollow: boolean;
}

export interface SeoEditorPanelProps {
  readonly seo: PageSeoDto;
  /**
   * Saves and returns what was STORED — not what was typed.
   *
   * The panel re-seeds from the result, so a value the API normalised (a blank
   * becoming null, and with it a field going back to the entity's own words) is
   * what the merchant sees next. Every caller is a server action; the shape is
   * the smallest thing they all satisfy.
   */
  save(fields: SeoEditorFields): Promise<{ ok: boolean; data?: PageSeoDto; error?: string }>;
  /**
   * The label on the title field — "Page title", "Collection title", "Post
   * title". The rest of the chrome is the same sentence for every entity, so
   * only this one is passed.
   */
  readonly titleLabelKey?: string;
  /** What the empty preview says when nothing has a title yet. */
  readonly untitled: string;
}

export function SeoEditorPanel({
  seo: initial,
  save: persist,
  titleLabelKey = 'page.seo.pageTitle',
  untitled,
}: SeoEditorPanelProps) {
  const t = useTranslate();
  const [seo, setSeo] = useState(initial);
  const [title, setTitle] = useState(initial.title ?? '');
  const [description, setDescription] = useState(initial.description ?? '');
  const [canonicalUrl, setCanonicalUrl] = useState(initial.canonicalUrl ?? '');
  const [noIndex, setNoIndex] = useState(initial.noIndex);
  const [noFollow, setNoFollow] = useState(initial.noFollow);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);

  const dirty =
    title !== (seo.title ?? '') ||
    description !== (seo.description ?? '') ||
    canonicalUrl !== (seo.canonicalUrl ?? '') ||
    noIndex !== seo.noIndex ||
    noFollow !== seo.noFollow;
  useUnsavedChanges(dirty);

  const save = () => {
    setError(null);
    startTransition(async () => {
      const result = await persist({
        title: title.trim() === '' ? null : title,
        description: description.trim() === '' ? null : description,
        canonicalUrl: canonicalUrl.trim() === '' ? null : canonicalUrl,
        noIndex,
        noFollow,
      });
      if (!result.ok || !result.data) {
        setError(result.error ?? t('state.saveFailed'));
        return;
      }
      /**
       * The server's preview, not a locally recomputed one — and the fields
       * with it, so clearing one and seeing the derived value come back is the
       * panel telling the truth rather than the panel guessing.
       */
      setSeo(result.data);
      setTitle(result.data.title ?? '');
      setDescription(result.data.description ?? '');
      setCanonicalUrl(result.data.canonicalUrl ?? '');
    });
  };

  const counter = (value: string, limit: number, fallbackLength: number) => {
    const length = value.trim() === '' ? fallbackLength : value.length;
    return `${length} of about ${limit} characters`;
  };

  return (
    <Card>
      <Box padding="200">
        <BlockStack gap="400">
          <BlockStack gap="100">
            <Text as="h2" variant="headingSm">
              {t('page.seo.title')}
            </Text>
            <Text as="p" tone="subdued" variant="bodySm">
              {t('page.seo.description')}
            </Text>
          </BlockStack>

          {error ? (
            <Banner tone="critical" title={t('page.seo.error')}>
              <Text as="p">{error}</Text>
            </Banner>
          ) : null}

          {/**
            * The preview first, because it is the thing being decided. It is
            * whatever the server last returned — so it is empty of surprises
            * after a save and honest before one.
            */}
          <Box padding="300" background="surfaceSecondary" borderRadius="200">
            <BlockStack gap="100">
              <Text as="p" variant="bodySm" tone="subdued">
                {seo.preview.url}
              </Text>
              <Text as="p" variant="headingSm">
                {seo.preview.title || untitled}
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                {seo.preview.description || 'No description — search engines will pick one.'}
              </Text>
            </BlockStack>
          </Box>

          {seo.preview.warnings.length > 0 ? (
            <BlockStack gap="100">
              {seo.preview.warnings.map((warning) => (
                <Text key={warning} as="p" tone="caution" variant="bodySm">
                  {warning}
                </Text>
              ))}
            </BlockStack>
          ) : null}

          <TextField
            label={t(titleLabelKey)}
            value={title}
            autoComplete="off"
            disabled={pending}
            onChange={setTitle}
            helpText={counter(title, TITLE_MAX, seo.preview.title.length)}
          />

          <TextField
            label={t('page.seo.metaDescription')}
            value={description}
            multiline={3}
            autoComplete="off"
            disabled={pending}
            onChange={setDescription}
            helpText={counter(description, DESCRIPTION_MAX, seo.preview.description.length)}
          />

          <TextField
            label={t('page.seo.canonical')}
            value={canonicalUrl}
            autoComplete="off"
            disabled={pending}
            onChange={setCanonicalUrl}
            helpText={t('page.seo.canonical.help')}
          />

          <BlockStack gap="200">
            <Checkbox
              label={t('page.seo.noIndex')}
              checked={noIndex}
              disabled={pending}
              onChange={setNoIndex}
              helpText={t('page.seo.noIndex.help')}
            />
            <Checkbox
              label={t('page.seo.noFollow')}
              checked={noFollow}
              disabled={pending}
              onChange={setNoFollow}
            />
          </BlockStack>

          <InlineStack gap="200" blockAlign="center">
            <Button variant="primary" loading={pending} disabled={!dirty} onClick={save}>
              {t('page.seo.save')}
            </Button>
            {seo.noIndex ? <Badge>{t('page.seo.hidden')}</Badge> : null}
          </InlineStack>
        </BlockStack>
      </Box>
    </Card>
  );
}
