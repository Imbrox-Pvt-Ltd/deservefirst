'use client';

/**
 * Web · components/BlogPostEditor.tsx
 * Writing a post, publishing it, or scheduling it.
 *
 * Scheduling is not a third status. A scheduled post is `published` with a date
 * in the future, and the storefront asks `isVisible` rather than reading the
 * status — so this screen has to make the difference between "live" and "will
 * go live" obvious from the badge alone. A merchant who thinks a post is out
 * when it is not will find out from whoever was waiting for it.
 * Layer: web.
 */

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { storePaths } from '@deservefirst/contracts';
import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  InlineStack,
  Page,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import {
  readArticleTranslations,
  saveArticleTranslations,
  saveBlogPost,
  saveBlogPostSeo,
} from '../app/actions/content-editing';
import { SeoEditorPanel } from './SeoEditorPanel';
import { TranslationsEditorPanel } from './TranslationsEditorPanel';
import type { BlogPostDto, BlogPostSeoDto, ProductTranslationsDto } from '../lib/types';

/** `datetime-local` wants `YYYY-MM-DDTHH:mm`, without the zone or seconds. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toISOString().slice(0, 16);
}

export function BlogPostEditor({
  handle,
  post,
  seo,
  translations,
}: {
  handle: string;
  post: BlogPostDto;
  /**
   * The stored search listing (**B42-003**), or null when it could not be read.
   *
   * An article is the entity a merchant is most likely to write a meta
   * description for on purpose — its title is a headline, and the snippet is
   * what decides whether anybody clicks. It had no panel at all until this
   * batch, which was at least honest; a panel that saved nowhere would not
   * have been.
   */
  seo?: BlogPostSeoDto | null;
  /**
   * The store's languages and this post's text in the first of them
   * (**B54-005**), or null when they could not be read.
   */
  translations?: ProductTranslationsDto | null;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState(post.title);
  const [body, setBody] = useState(post.body);
  const [publishedAt, setPublishedAt] = useState(toLocalInput(post.publishedAt));
  const [error, setError] = useState<string | null>(null);

  const scheduled =
    post.status === 'published' &&
    post.publishedAt !== null &&
    new Date(post.publishedAt).getTime() > Date.now();

  const live = post.status === 'published' && !scheduled;
  const dirty =
    title !== post.title || body !== post.body || publishedAt !== toLocalInput(post.publishedAt);

  const run = (patch: Parameters<typeof saveBlogPost>[3]) =>
    startTransition(async () => {
      setError(null);
      const result = await saveBlogPost(handle, post.id, post.version, patch);
      if (!result.ok) {
        setError(result.error ?? t('state.saveFailed'));
        return;
      }
      router.refresh();
    });

  return (
    <Page
      title={post.title}
      backAction={{ content: 'Blog posts', url: storePaths.articles(handle) }}
    >
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title={t('state.saveFailed')}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        <Card>
          <BlockStack gap="300">
            <InlineStack gap="200" blockAlign="center">
              {/*
                * Three states from two fields. "Scheduled" is the one that gets
                * mistaken for live, so it says the date rather than just a word.
                */}
              <Badge tone={live ? 'success' : scheduled ? 'attention' : undefined}>
                {live ? 'Live' : scheduled ? 'Scheduled' : 'Draft'}
              </Badge>
              {scheduled && post.publishedAt ? (
                <Text as="span" tone="subdued" variant="bodySm">
                  Goes live {new Date(post.publishedAt).toLocaleString()} — not visible yet
                </Text>
              ) : null}
            </InlineStack>

            <TextField label={t('article.field.title')} value={title} onChange={setTitle} autoComplete="off" />
            <TextField
              label={t('article.field.content')}
              value={body}
              onChange={setBody}
              autoComplete="off"
              multiline={10}
              helpText={t('article.field.content.help')}
            />
          </BlockStack>
        </Card>

        {translations ? (
          /**
           * This post in the store's other languages (**B54-005**).
           *
           * An article is the entity most worth translating — it is all copy —
           * and the API has served this pair since Batch 54 with no screen able
           * to reach it.
           */
          <TranslationsEditorPanel
            translations={translations}
            emptyKey="article.translations.none"
            labelFor={(field) => t(`article.field.${field}`)}
            read={(locale) => readArticleTranslations(post.id, locale)}
            save={(locale, values) => saveArticleTranslations(handle, post.id, locale, values)}
          />
        ) : null}

        {seo ? (
          /**
           * Absent rather than disabled when the listing could not be read: a
           * form somebody can type into and cannot save is the shape this
           * batch exists to remove.
           */
          <SeoEditorPanel
            seo={seo}
            untitled="Untitled post"
            titleLabelKey="article.seo.fieldTitle"
            save={(fields) => saveBlogPostSeo(handle, post.id, fields)}
          />
        ) : null}

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">
              Visibility
            </Text>

            <TextField
              label={t('article.field.publishDate')}
              type="datetime-local"
              value={publishedAt}
              onChange={setPublishedAt}
              autoComplete="off"
              helpText={t('article.field.publishDate.help')}
            />

            <InlineStack gap="200">
              {post.status === 'draft' ? (
                <Button
                  variant="primary"
                  disabled={pending || !body.trim()}
                  onClick={() =>
                    run({
                      title,
                      body,
                      status: 'published',
                      publishedAt: publishedAt ? new Date(publishedAt).toISOString() : null,
                    })
                  }
                >
                  {publishedAt && new Date(publishedAt).getTime() > Date.now()
                    ? 'Schedule'
                    : 'Publish now'}
                </Button>
              ) : (
                <Button
                  disabled={pending}
                  onClick={() => run({ title, body, status: 'draft' })}
                >
                  Revert to draft
                </Button>
              )}

              <Button
                disabled={pending || !dirty}
                onClick={() =>
                  run({
                    title,
                    body,
                    // Only sent when it changed, so saving text on a live post
                    // does not quietly move its publish date.
                    ...(publishedAt !== toLocalInput(post.publishedAt)
                      ? { publishedAt: publishedAt ? new Date(publishedAt).toISOString() : null }
                      : {}),
                  })
                }
              >
                Save
              </Button>
            </InlineStack>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
