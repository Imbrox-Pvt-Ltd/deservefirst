'use client';

/**
 * Web · components/account/AccountSecurityScreen.tsx
 * The heading and measure of the person's own security settings.
 *
 * **B82-014.** `/account/security` rendered `<h1>Security</h1>` and `How you
 * sign in to your account.` on a French seat. `page.security` and
 * `page.security.sub` were ALREADY in both catalogues and wired to nothing, so
 * the gap's "add one catalogue key each" asked for keys that existed — what was
 * missing was a client component to resolve them, which is how every other
 * server route in this admin has reached the catalogue since **B38-002**.
 *
 * A screen component rather than moving the `Page` into `TwoStepSettings`:
 * that component turns two-step on and off and should not also own the screen
 * it happens to be the only child of. If a second card is ever added here, it
 * goes beside `TwoStepSettings`, not inside it.
 * Layer: web.
 */

import { Page, useTranslate } from '@deservefirst/ui';

import { TwoStepSettings } from './TwoStepSettings';

export function AccountSecurityScreen({ mfaEnabled }: { mfaEnabled: boolean }) {
  const t = useTranslate();

  return (
    <Page title={t('page.security')} subtitle={t('page.security.sub')} narrowWidth backAction={{ content: t('account.title'), url: '/account' }}>
      <TwoStepSettings enabled={mfaEnabled} />
    </Page>
  );
}
