'use client';

/**
 * Web · components/PageSeoPanel.tsx
 * The search listing for a page: what a search engine will show, and the
 * fields that decide it.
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
 * Saved separately from the page body, matching the endpoint: a body edit must
 * not silently rewrite a description somebody tuned.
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
} from '@deservefirst/ui';
import { useState, useTransition } from 'react';

import { savePageSeo } from '../app/actions/content';
import type { PageSeoDto } from '../lib/types';

/** Core's advisory limits, shown as a counter rather than enforced. */
const TITLE_MAX = 60;
const DESCRIPTION_MAX = 160;

export interface PageSeoPanelProps {
  readonly handle: string;
  readonly pageId: string;
  readonly seo: PageSeoDto;
}

export function PageSeoPanel({ handle, pageId, seo: initial }: PageSeoPanelProps) {
  const [seo, setSeo] = useState(initial);
  const [title, setTitle] = useState(initial.title ?? '');
  const [description, setDescription] = useState(initial.description ?? '');
  const [canonicalUrl, setCanonicalUrl] = useState(initial.canonicalUrl ?? '');
  const [noIndex, setNoIndex] = useState(initial.noIndex);
  const [noFollow, setNoFollow] = useState(initial.noFollow);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const dirty =
    title !== (seo.title ?? '') ||
    description !== (seo.description ?? '') ||
    canonicalUrl !== (seo.canonicalUrl ?? '') ||
    noIndex !== seo.noIndex ||
    noFollow !== seo.noFollow;

  const save = () => {
    setError(null);
    startTransition(async () => {
      const result = await savePageSeo(handle, pageId, {
        title: title.trim() === '' ? null : title,
        description: description.trim() === '' ? null : description,
        canonicalUrl: canonicalUrl.trim() === '' ? null : canonicalUrl,
        noIndex,
        noFollow,
      });
      if (!result.ok || !result.data) {
        setError(result.error ?? 'Could not save the search listing.');
        return;
      }
      // The server's preview, not a locally recomputed one.
      setSeo(result.data);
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
              Search engine listing
            </Text>
            <Text as="p" tone="subdued" variant="bodySm">
              How this page appears in search results. Leave a field blank and the page&rsquo;s
              own title and content are used.
            </Text>
          </BlockStack>

          {error ? (
            <Banner tone="critical" title="That did not save">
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
                {seo.preview.title || 'Untitled page'}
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
            label="Page title"
            value={title}
            autoComplete="off"
            disabled={pending}
            onChange={setTitle}
            helpText={counter(title, TITLE_MAX, seo.preview.title.length)}
          />

          <TextField
            label="Meta description"
            value={description}
            multiline={3}
            autoComplete="off"
            disabled={pending}
            onChange={setDescription}
            helpText={counter(description, DESCRIPTION_MAX, seo.preview.description.length)}
          />

          <TextField
            label="Canonical URL"
            value={canonicalUrl}
            autoComplete="off"
            disabled={pending}
            onChange={setCanonicalUrl}
            helpText="Optional. Point search engines at the original when this page duplicates one."
          />

          <BlockStack gap="200">
            <Checkbox
              label="Hide from search engines"
              checked={noIndex}
              disabled={pending}
              onChange={setNoIndex}
              helpText="Adds noindex. The page stays reachable by anyone with the address."
            />
            <Checkbox
              label="Do not follow links on this page"
              checked={noFollow}
              disabled={pending}
              onChange={setNoFollow}
            />
          </BlockStack>

          <InlineStack gap="200" blockAlign="center">
            <Button variant="primary" loading={pending} disabled={!dirty} onClick={save}>
              Save search listing
            </Button>
            {seo.noIndex ? <Badge>Hidden from search</Badge> : null}
          </InlineStack>
        </BlockStack>
      </Box>
    </Card>
  );
}
