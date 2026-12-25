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
 *
 * **B82-014.** The route fetches and handles the refusal; every word a person
 * reads lives in `BlogsList`, which is a client component and can therefore
 * reach the catalogue. Same split as `blogs/[id]` → `BlogDetail`.
 * Layer: web.
 */

import { BlogsList } from '../../../../../components/BlogsList';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../../lib/api';
import type { BlogRecord } from '../../../../../lib/content-admin';
import { contentRights } from '../../../../../lib/content-admin-read';

export default adminScreen('/store/:handle/content/blogs', async function BlogsPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;

  try {
    const [response, rights] = await Promise.all([
      apiFetch<BlogRecord[]>('/content/blogs?limit=250'),
      contentRights(),
    ]);

    return <BlogsList handle={handle} blogs={response.data} canManage={rights.publish} now={Date.now()} />;
  } catch (error) {
    return (
      <ErrorState
        pageTitle="error.page.blogs"
        backUrl={`/store/${handle}/content/articles`}
        title="error.load"
        resource="error.resource.blogs"
        {...refusal(error)}
      />
    );
  }
});
