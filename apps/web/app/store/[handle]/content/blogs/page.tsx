/**
 * Web · app/store/[handle]/content/blogs/page.tsx
 * The blogs a store's posts are filed under.
 *
 * **B55-005.** Reached from Blog posts rather than from the rail: the captured
 * nav says "Blog posts", and `blogResource` declares no screens for exactly
 * that reason — a top-level Blogs section would be drift. What was missing is
 * not a nav entry but a route to a capability: a blog could be created
 * implicitly by writing the first post and then never renamed or translated,
 * because nothing in the admin could reach it.
 * Layer: web.
 */

import Link from 'next/link';

import { storefrontPaths } from '@deservefirst/contracts';

import { BlockStack, Card, InlineStack, Page, Text } from '@deservefirst/ui';

import { ErrorState } from '../../../../../components/ErrorState';
import { apiFetch } from '../../../../../lib/api';
import type { BlogDto } from '../../../../../lib/types';

export default async function BlogsPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;

  try {
    const response = await apiFetch<BlogDto[]>('/content/blogs');

    return (
      <Page title="Blogs" backAction={{ url: `/store/${handle}/content/articles` }}>
        <BlockStack gap="300">
          <Text as="p" tone="subdued" variant="bodySm">
            The blogs your posts are filed under, and what they are called.
          </Text>

          {response.data.map((blog) => (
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
                    {/* The address, shown and not editable — moving it is a URL
                        change and its own decision (§37.6). Built from the
                        contract rather than spelled here, so it stays true if
                        the storefront's routing ever moves. */}
                    <Text as="p" tone="subdued" variant="bodySm">
                      {storefrontPaths.blog(blog.handle)}
                    </Text>
                  </BlockStack>
                </InlineStack>
              </Link>
            </Card>
          ))}

          {response.data.length === 0 ? (
            /**
             * A store has no blog until its first post is written — the
             * platform creates "News" then. Saying so beats an empty page that
             * reads as a broken list.
             */
            <Card>
              <Text as="p" tone="subdued" variant="bodySm">
                No blogs yet. One is created the first time you write a post.
              </Text>
            </Card>
          ) : null}
        </BlockStack>
      </Page>
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="error.page.blogs"
        backUrl={`/store/${handle}/content/articles`}
        title="error.load"
        resource="error.resource.blogs"
        message={error instanceof Error ? error.message : 'error.unknown'}
      />
    );
  }
}
