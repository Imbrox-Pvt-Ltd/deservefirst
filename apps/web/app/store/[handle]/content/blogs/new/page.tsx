/**
 * Web · app/store/[handle]/content/blogs/new/page.tsx
 * Add blog: the blog form with nothing in it. No record exists until Save.
 * Layer: web.
 */

import { BlogDetail } from '../../../../../../components/BlogDetail';
import { alternateTemplates } from '../../../../../../lib/content-admin-read';

export default async function NewBlogPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return (
    <BlogDetail key="new" handle={handle} blog={null} templates={await alternateTemplates('blog')} />
  );
}
