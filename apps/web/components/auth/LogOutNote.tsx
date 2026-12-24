'use client';

/**
 * Web · components/auth/LogOutNote.tsx
 * The way out of the screens somebody meets before they have a store.
 *
 * They have no top bar, so without this a person signed in with the wrong
 * address, or on somebody else's computer, could only close the tab.
 * Layer: web.
 */

import { useAction, useTranslate } from '@deservefirst/ui';

import { signOut } from '../../app/actions/auth';

export function LogOutNote() {
  const t = useTranslate();
  const { pending, run } = useAction(async () => {
    await signOut().catch(() => undefined);
    // A whole new page: nothing of the session may stay in this one.
    window.location.assign('/lookup');
  });
  return (
    <button type="button" className="df-auth__out" disabled={pending} onClick={() => void run()}>
      {t('auth.logOut')}
    </button>
  );
}
