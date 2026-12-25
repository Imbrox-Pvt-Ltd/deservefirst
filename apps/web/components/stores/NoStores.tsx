'use client';

/**
 * Web · components/stores/NoStores.tsx
 * Signed in, with nothing to open yet.
 *
 * A DESIGNED SCREEN, not an error. Somebody who has just created an account is
 * supposed to arrive here, and the reference makes it an empty state with one
 * action. Rendering the store picker with an empty list instead — which is what
 * happened before — shows "Choose a store" above nothing at all.
 *
 * An operator often has no store at all, and this is where sign-in leaves
 * them, so it also points to the screens they came for.
 * Layer: web.
 */

import type { ReactNode } from 'react';

import { organizationPaths } from '@deservefirst/contracts';
import { AuthShell, BlockStack, Button, themeMeta, useTranslate } from '@deservefirst/ui';

import { LogOutNote } from '../auth/LogOutNote';

export function NoStores({
  operator = false,
  notice = null,
  paused = false,
}: {
  readonly operator?: boolean;
  /** What the person still has to do about their own account. */
  readonly notice?: ReactNode;
  /**
   * Their store waits for its owner. A colleague may not open stores of their
   * own, so the button would only be refused.
   */
  readonly paused?: boolean;
}) {
  const t = useTranslate();
  return (
    <AuthShell
      brandName={themeMeta.platformName}
      showName
      title={t('stores.none.title')}
      subtitle={paused ? undefined : t('stores.none.body')}
      pageNote={<LogOutNote />}
    >
      <BlockStack gap="300">
        {notice}
        {paused ? null : (
          <Button variant="primary" size="large" fullWidth url={organizationPaths.createFirstStore()}>
            {t('stores.none.create')}
          </Button>
        )}
        {operator ? (
          <Button size="large" fullWidth url="/platform">
            {t('stores.none.operator')}
          </Button>
        ) : null}
      </BlockStack>
    </AuthShell>
  );
}
