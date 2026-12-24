/**
 * Web · app/partners/layout.tsx
 * The gate for everything on the partner surface.
 *
 * Sign-in is checked here rather than in each screen, and it redirects with the
 * path being opened so signing in returns you where you were going. Which
 * PARTNER you may open is a separate question, answered one level down — being
 * signed in does not make you staff anywhere.
 * Layer: web.
 */

import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { signInUrl } from '../../lib/auth-entry';
import { SessionUnreadable } from '../../components/SessionUnreadable';
import { keepOpen } from '../../lib/keep-open';
import { readSession } from '../../lib/stores';

export default keepOpen(async function PartnersLayout({ children }: { children: ReactNode }) {
  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  if (read.kind === 'signedOut') redirect(signInUrl('/partners'));
  return <>{children}</>;
});
