'use client';

/**
 * Web · components/auth/AddressRow.tsx
 * The address already given, and the way to give another.
 *
 * Shown and not editable: a different address is a different flow, so "Change"
 * is a step back to the lookup rather than an edit in place.
 * Layer: web.
 */

import { Link, useTranslate } from '@deservefirst/ui';

export function AddressRow({ email, labelled = false }: { readonly email: string; readonly labelled?: boolean }) {
  const t = useTranslate();
  return (
    <div className="df-auth__address">
      <span>
        {labelled ? <small>{t('auth.emailAddress')}</small> : null}
        {email}
      </span>
      <Link removeUnderline={!labelled} url="/lookup">
        {t(labelled ? 'auth.changeEmail' : 'auth.changeEmail.long')}
      </Link>
    </div>
  );
}
