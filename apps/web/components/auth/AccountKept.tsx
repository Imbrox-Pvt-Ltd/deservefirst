'use client';

/**
 * Web · components/auth/AccountKept.tsx
 * The account was kept, and others wait for its owner to look at them.
 *
 * Said before the sign-in: colleagues are shut out from this moment on, and
 * only the person reading this can change that.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';

import { AuthShell, Button, useTranslate } from '@deservefirst/ui';

import { signInUrl } from '../../lib/auth-entry';

export function AccountKept({
  brandName,
  email = null,
}: {
  readonly brandName: string;
  readonly email?: string | null;
}) {
  const t = useTranslate();
  const router = useRouter();
  const next = `${signInUrl('/account/access')}${email ? `&email=${encodeURIComponent(email)}` : ''}`;
  return (
    <AuthShell
      brandName={brandName}
      title={t('auth.kept.title')}
      subtitle="auth.kept.body"
      pageNote={t('auth.needHelp.store')}
    >
      <Button variant="primary" size="large" fullWidth onClick={() => router.push(next)}>
        {t('auth.kept.go')}
      </Button>
    </AuthShell>
  );
}
