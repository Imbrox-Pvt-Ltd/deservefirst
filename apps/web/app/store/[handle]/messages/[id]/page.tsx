/**
 * Web · app/store/[handle]/messages/[id]/page.tsx
 * One contact message in full. Opening the page changes nothing by itself: the
 * screen marks the message read once somebody is looking at it.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../components/ErrorState';
import { MessageDetail } from '../../../../../components/MessageDetail';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../lib/api';
import { keepOpen } from '../../../../../lib/keep-open';
import { storeClock } from '../../../../../lib/store-clock';
import { currentSession } from '../../../../../lib/stores';
import { MANAGE_MESSAGES, messageTime, type MessageDto } from '../../../../../lib/messages';

export default adminScreen('/store/:handle/messages/:id', keepOpen(async function MessagePage({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const [{ data }, clock, session] = await Promise.all([
      apiFetch<MessageDto>(`/storefront/contact-messages/${encodeURIComponent(id)}`),
      storeClock(),
      currentSession(),
    ]);
    return (
      <MessageDetail
        key={data.id}
        handle={handle}
        message={data}
        receivedAt={messageTime(data.createdAt, clock, true)}
        canManage={session?.permissions.includes(MANAGE_MESSAGES) ?? false}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="error.page.messages"
        backUrl={`/store/${handle}/messages`}
        title="error.load"
        resource="error.resource.messages"
        {...refusal(error)}
      />
    );
  }
}));
