/**
 * Web · app/store/[handle]/content/comments/[id]/page.tsx
 * One blog comment in full, with its post and what has been decided about it.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { CommentDetail } from '../../../../../../components/CommentDetail';
import { ErrorState } from '../../../../../../components/ErrorState';
import { apiFetch, isNotFound, refusal } from '../../../../../../lib/api';
import type { CommentDetailDto } from '../../../../../../lib/comments';
import { currentSession } from '../../../../../../lib/stores';

export default async function CommentDetailPage({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;
  const session = await currentSession();

  try {
    const { data } = await apiFetch<CommentDetailDto>(
      `/content/comments/${encodeURIComponent(id)}/detail`,
    );
    return (
      <CommentDetail
        // A fresh version is a fresh screen: no stale banner or status survives it.
        key={data.version}
        handle={handle}
        comment={data}
        locale={session?.locale ?? 'en'}
        canManage={session?.permissions.includes('content.manage') ?? false}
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
}
