/**
 * Web · app/platform/layout.tsx
 * The gate for the operator surface.
 *
 * Two checks, and the second is the point: being signed in is not being an
 * operator. A merchant who guesses this URL is sent to their own admin rather
 * than shown an empty operator console, because a console that renders and then
 * refuses every action is worse than one that is not there.
 * Layer: web.
 */

import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { OperatorShell } from '../../components/OperatorShell';
import { PlatformLoadError } from '../../components/platform/PlatformLoadError';
import { refusal } from '../../lib/api';
import { signInUrl } from '../../lib/auth-entry';
import { readSession } from '../../lib/stores';

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  const read = await readSession();
  if (read.kind === 'failed') {
    return (
      <PlatformLoadError
        titleKey="session.unreadable"
        resourceKey="error.resource.session"
        error={refusal(read.error)}
      />
    );
  }
  if (read.kind === 'signedOut') redirect(signInUrl('/platform'));
  const { session } = read;

  // Holding any platform permission IS being an operator — the API derives
  // `accessType` the same way, from holding a platform-category role.
  const isOperator = session.permissions.some((permission) => permission.startsWith('platform.'));
  if (!isOperator) redirect('/');

  return <OperatorShell>{children}</OperatorShell>;
}
