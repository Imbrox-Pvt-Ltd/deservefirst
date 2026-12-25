/**
 * Web · app/store/[handle]/content/comments/[id]/page.tsx
 * One blog comment in full, with its post and what has been decided about it.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { CommentDetail } from '../../../../../../components/CommentDetail';
import { ErrorState } from '../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../lib/api';
import type { CommentDetailDto } from '../../../../../../lib/comments';
import { keepOpen } from '../../../../../../lib/keep-open';
import { currentSession } from '../../../../../../lib/stores';

export default adminScreen('/store/:handle/content/comments/:id', keepOpen(async function CommentDetailPage({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const session = await currentSession();
    const { data } = await apiFetch<CommentDetailDto>(
      `/content/comments/${encodeURIComponent(id)}/detail`,
    );
    return (
      <CommentDetail
        handle={handle}
        comment={data}
        canManage={session?.permissions.includes('content.publish') ?? false}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="error.page.comments"
        backUrl={`/store/${handle}/content/comments`}
        title="error.load"
        resource="error.resource.comment"
        {...refusal(error)}
      />
    );
  }
}));
