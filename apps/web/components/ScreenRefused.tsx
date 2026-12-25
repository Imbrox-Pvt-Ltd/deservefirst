'use client';

/**
 * Web · components/ScreenRefused.tsx
 * What stands in place of a screen somebody may not open, or a store lacks.
 *
 * Drawn by `adminScreen` before the page has asked for anything.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';

import type { UnavailableScreen } from '@deservefirst/contracts';

import { ErrorState } from './ErrorState';
import { NotForThisStore } from './NotForThisStore';

export function ScreenRefused({ right }: { readonly right: string }) {
  return (
    <ErrorState
      pageTitle="access.refused.page"
      title="access.refused.title"
      message="access.denied.permissionMissing"
      messageValues={{ permission: right }}
      tone="warning"
    />
  );
}

export function ScreenSwitchedOff({ handle, screen }: { readonly handle: string; readonly screen: UnavailableScreen }) {
  const router = useRouter();
  return <NotForThisStore handle={handle} screen={screen} onHome={(path) => router.push(path)} />;
}
