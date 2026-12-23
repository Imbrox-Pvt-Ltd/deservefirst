'use client';

/**
 * Web · components/BlogsList.tsx
 * The blogs a store's posts are filed under, in the reader's language.
 *
 * **B82-014.** This screen's `h1` said `Blogs` on a French seat, and the reason
 * on record for three batches was that `useTranslate` is a client hook and the
 * route is a server component. That reason was false — `kit/Page` is already
 * `'use client'` and already calls the hook — but it was also beside the point,
 * because the fix never needed the primitive: the admin has resolved server
 * copy this way since **B38-002**, by putting a client component between the
 * route and its heading. `ErrorState`, `EntityList`, `BlogDetail` and the other
 * fifty-odd screens all do it. This is the same move, not a new one.
 *
 * Deliberately NOT a `titleKey` prop on `Page`. `Page` draws every `h1` in the
 * product and 35 of its 59 call sites already hand it `t('…')`; a second prop
 * meaning the same thing would be a parallel vocabulary for one sentence, and
 * the second one drifts — the objection this file's own test records against
 * `banner.saveFailed` beside `state.saveFailed`.
 *
 * The route keeps the fetch and the refusal. Everything a person reads is here.
 * Layer: web.
 */

import Link from 'next/link';

import { storefrontPaths } from '@deservefirst/contracts';

import { BlockStack, Card, InlineStack, Page, Text, useTranslate } from '@deservefirst/ui';

import type { BlogRecord } from '../lib/content-admin';
import { useFreshList } from './content/use-fresh-list';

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
  useFreshList(now);

  return (
    <Page
      title={t('blogs.title')}
      backAction={{ content: t('articles.title'), url: `/store/${handle}/content/articles` }}
      primaryAction={
        canManage ? { content: t('cms.blogs.add'), url: `/store/${handle}/content/blogs/new` } : undefined
      }
    >
      <BlockStack gap="300">
        <Text as="p" tone="subdued" variant="bodySm">
          {t('blogs.subtitle')}
        </Text>

        {blogs.map((blog) => (
          <Card key={blog.id}>
            <Link
              href={`/store/${handle}/content/blogs/${blog.id}`}
              style={{ textDecoration: 'none', color: 'inherit' }}
            >
              <InlineStack align="space-between" blockAlign="center">
                <BlockStack gap="50">
                  <Text as="h2" variant="headingSm">
                    {blog.title}
                  </Text>
                  {/* The address, changed on the blog itself. Built from the
                      contract rather than spelled here, so it stays true if
                      the storefront's routing ever moves. */}
                  <Text as="p" tone="subdued" variant="bodySm">
                    {storefrontPaths.blog(blog.handle)}
                  </Text>
                </BlockStack>
                <Text as="span" tone="subdued" variant="bodySm">
                  {t(`cms.comments.${blog.commentPolicy}`)}
                </Text>
              </InlineStack>
            </Link>
          </Card>
        ))}

        {blogs.length === 0 ? (
          /**
           * A store has no blog until its first post is written — the platform
           * creates "News" then. Saying so beats an empty page that reads as a
           * broken list.
           *
           * The ONE key this gap actually needed. `blogs.title` and
           * `blogs.subtitle` were already in both catalogues and wired to
           * nothing; this sentence had no key at all, and the gap that asked
           * for two new keys never mentioned it.
           */
          <Card>
            <Text as="p" tone="subdued" variant="bodySm">
              {t('blogs.empty')}
            </Text>
          </Card>
        ) : null}
      </BlockStack>
    </Page>
  );
}
