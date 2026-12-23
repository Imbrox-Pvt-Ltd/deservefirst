'use client';

/**
 * Web · components/auth/HaveAccountNote.tsx
 * Under a form that makes an account: the way to log in to one instead.
 * Layer: web.
 */

import { Link, useTranslate } from '@deservefirst/ui';

export function HaveAccountNote() {
  const t = useTranslate();
  return (
    <span className="df-auth__note">
      {t('auth.haveAccount')} <Link url="/lookup">{t('auth.login.do')}</Link>
    </span>
  );
}
