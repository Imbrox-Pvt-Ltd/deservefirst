'use client';

/**
 * Web · components/stores/StoreNotYours.tsx
 * Said in place of a store that this person cannot enter.
 *
 * The same words whether the store exists or not: which addresses are taken is
 * not for them to learn here.
 * Layer: web.
 */

import { AuthShell, Button, themeMeta, useTranslate } from '@deservefirst/ui';

import { LogOutNote } from '../auth/LogOutNote';

export function StoreNotYours({ handle }: { readonly handle: string }) {
  const t = useTranslate();
  return (
    <AuthShell
      brandName={themeMeta.platformName}
      title={t('store.notYours.title')}
      subtitle={t('store.notYours.body', { handle })}
      pageNote={<LogOutNote />}
    >
      <Button size="large" fullWidth url="/">{t('store.notYours.others')}</Button>
    </AuthShell>
  );
}
