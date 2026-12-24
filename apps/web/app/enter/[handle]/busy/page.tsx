/**
 * Web · app/enter/[handle]/busy/page.tsx
 * The store could not be opened because the server gave no answer.
 *
 * `/enter` has no screen of its own, and sending somebody on into a store the
 * session is not in would only send them back to it, round and round.
 * Layer: web.
 */

import { AuthNoAnswer } from '../../../../components/auth/AuthNoAnswer';
import { safeReturnPath } from '../../../../lib/auth-entry';

export default async function StoreBusyPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const { returnPath } = await searchParams;
  const wanted = safeReturnPath(typeof returnPath === 'string' ? returnPath : null);
  const again = `/enter/${encodeURIComponent(handle)}${wanted ? `?returnPath=${encodeURIComponent(wanted)}` : ''}`;
  return (
    <AuthNoAnswer
      title="session.unreadable"
      refusal={{ ok: false, error: 'error.unreachable', retry: true }}
      again={again}
    />
  );
}
