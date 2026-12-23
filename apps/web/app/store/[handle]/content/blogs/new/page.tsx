/**
 * Web · app/store/[handle]/content/blogs/new/page.tsx
 * Add blog: the blog form with nothing in it. No record exists until Save.
 * Layer: web.
 */

import { BlogDetail } from '../../../../../../components/BlogDetail';
import { ErrorState } from '../../../../../../components/ErrorState';
import { alternateTemplates, contentRights, customFields } from '../../../../../../lib/content-admin-read';

export default async function NewBlogPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const rights = await contentRights();
  if (!rights.publish) {
    return (
      <ErrorState
        pageTitle="cms.blogs.add"
        title="cms.readOnly.title"
        message="access.denied.permissionMissing"
        messageValues={{ permission: 'content.publish' }}
        backUrl={`/store/${handle}/content/blogs`}
      />
    );
  }
  return (
    <BlogDetail
      key="new"
      handle={handle}
      blog={null}
      templates={await alternateTemplates('blog')}
      rights={rights}
      fields={await customFields('blog')}
    />
  );
}
