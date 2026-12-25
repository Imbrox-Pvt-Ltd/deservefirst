'use client';

/**
 * Web · components/StorePicker.tsx
 * Which store to open, for somebody who has more than one (§8.4.3).
 *
 * It is the last step of signing in, so it looks like the steps before it.
 * Every row goes through /enter, which puts the session in that store; a link
 * straight to the store would change the address and leave the session behind.
 * Layer: web.
 */

import type { ReactNode } from 'react';

import { AuthShell, BlockStack, Button, SettingsRow, SettingsRows, themeMeta, useTranslate } from '@deservefirst/ui';

import { LogOutNote } from './auth/LogOutNote';

export interface StoreOption {
  readonly handle: string;
  readonly name: string;
}

export function StorePicker({ stores, createUrl = null, notice = null }: {
  readonly stores: readonly StoreOption[];
  /** Only where it would not be refused. */
  readonly createUrl?: string | null;
  /** What the person still has to do about their own account. */
  readonly notice?: ReactNode;
}) {
  const t = useTranslate();

  return (
    <AuthShell
      brandName={themeMeta.platformName}
      title={t('page.chooseStore')}
      subtitle={t('auth.continueTo', { brand: themeMeta.platformName })}
      pageNote={<LogOutNote />}
    >
      <BlockStack gap="400">
        {notice}
        <div className="df-auth__stores">
          <SettingsRows>
            {stores.map((store) => (
              <SettingsRow key={store.handle} href={`/enter/${store.handle}`} name={store.name} line={store.handle} mark={store.name} />
            ))}
          </SettingsRows>
        </div>
        {createUrl ? (
          <Button size="large" fullWidth url={createUrl}>{t('stores.none.create')}</Button>
        ) : null}
      </BlockStack>
    </AuthShell>
  );
}
