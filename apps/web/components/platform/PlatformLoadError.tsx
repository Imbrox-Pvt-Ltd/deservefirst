'use client';

/**
 * Web · components/platform/PlatformLoadError.tsx
 * An operator screen whose data did not arrive.
 *
 * Its own screen rather than an empty list, because on this surface the two
 * mean opposite things: "no modules" and "we could not ask" lead an operator to
 * different actions, and only one of them is safe. It offers the retry in place,
 * which `ErrorState` has no room for.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { Banner, Page, Text, useTranslate } from '@deservefirst/ui';

import type { ReleaseFailure } from '../../app/actions/platform-modules';

export function PlatformLoadError({
  titleKey,
  resourceKey,
  error,
  backUrl,
}: {
  readonly titleKey: string;
  readonly resourceKey: string;
  readonly error: ReleaseFailure;
  readonly backUrl?: string;
}) {
  const t = useTranslate();
  return (
    <Page title={t(titleKey)} backAction={backUrl ? { url: backUrl } : undefined}>
      <LoadErrorBanner resourceKey={resourceKey} error={error} />
    </Page>
  );
}

/** The same failure as part of a screen that otherwise loaded. */
export function LoadErrorBanner({
  resourceKey,
  error,
  onRetry,
}: {
  readonly resourceKey: string;
  readonly error: ReleaseFailure;
  /** Defaults to asking the server for the whole screen again. */
  readonly onRetry?: () => void;
}) {
  const router = useRouter();
  const t = useTranslate();
  const [pending, startTransition] = useTransition();

  return (
    <Banner
      tone="critical"
      title={t('error.load', { resource: t(resourceKey) })}
      action={{
        content: t(pending ? 'platform.retrying' : 'platform.retry'),
        onAction: onRetry ?? (() => startTransition(() => router.refresh())),
      }}
    >
      <Text as="p">{t(error.message, error.messageValues)}</Text>
    </Banner>
  );
}
