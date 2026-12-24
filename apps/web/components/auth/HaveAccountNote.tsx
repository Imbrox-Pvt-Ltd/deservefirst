'use client';

/**
 * Web · components/auth/HaveAccountNote.tsx
 * The last row of a signed-out card: log in instead of signing up, and back.
 * Layer: web.
 */

import { Link, useTranslate, themeMeta } from '@deservefirst/ui';

import type { FlowIntent } from '../../lib/auth-flow';

export function HaveAccountNote() {
  const t = useTranslate();
  return (
    <p className="df-auth__switch df-auth__switch--center">
      {t('auth.haveAccount')} <Link url="/lookup">{t('auth.login.do')}</Link>
    </p>
  );
}

/** Keeps where they were going, so an account made here ends there. */
export function NewHereNote({ returnPath, intent }: { readonly returnPath: string; readonly intent: FlowIntent }) {
  const t = useTranslate();
  const query = new URLSearchParams({
    ...(returnPath === '/' ? {} : { returnPath }),
    ...(intent === 'store' ? {} : { intent }),
  }).toString();
  return (
    <p className="df-auth__switch">
      {t('auth.newHere', { brand: themeMeta.platformName })}{' '}
      <Link removeUnderline url={query ? `/signup?${query}` : '/signup'}>
        {t('auth.getStarted')} <span aria-hidden>→</span>
      </Link>
    </p>
  );
}
