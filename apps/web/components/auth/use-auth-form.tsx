'use client';

/**
 * Web · components/auth/use-auth-form.tsx
 * What every signed-out form does when its answer is "no".
 *
 * The message is said in the reader's language. When trying again may work, the
 * form's own button says so: it already sends exactly what is on the screen, so
 * a second button beside it would only be a second way to press it.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Banner, useTranslate } from '@deservefirst/ui';

import type { AuthRefusal } from '../../lib/auth-call';

type Refused = Omit<AuthRefusal, 'ok'>;

export function useAuthForm(onRetryable?: () => void) {
  const t = useTranslate();
  const router = useRouter();
  const [refused, setRefused] = useState<Refused | null>(null);

  return {
    /** Asks, and answers null after showing why when it was refused. */
    async ask<T extends { readonly ok: boolean }>(
      call: () => Promise<T | AuthRefusal>,
    ): Promise<Exclude<T, { ok: false }> | null> {
      let answer: T | AuthRefusal;
      try {
        answer = await call();
      } catch {
        // The browser could not reach this site at all.
        answer = { ok: false, error: 'error.unreachable', retry: true };
      }
      if (answer.ok) {
        setRefused(null);
        return answer as Exclude<T, { ok: false }>;
      }
      const no = answer as AuthRefusal;
      setRefused(no);
      // A password is not left lying in a form nobody may come back to.
      if (no.retry) onRetryable?.();
      // Finished in another tab, expired, or tried too often: this form can do
      // nothing more, and its page knows where to go instead.
      // The same when what the page showed about the account has changed since.
      if (['auth.error.startAgain', 'auth.choice.needed', 'auth.choice.answered'].includes(no.error)) router.refresh();
      return null;
    },
    /** Something this screen can see is wrong before asking anybody. */
    refuse: (error: string, params?: Refused['params']) => setRefused({ error, params }),
    clear: () => setRefused(null),
    banner: refused ? <Banner tone="critical">{t(refused.error, refused.params)}</Banner> : null,
    /** Codes from the app are not looked at for a while; the message names the other ways in. */
    paused: refused?.error === 'auth.error.codesPaused',
    submitLabel: (key: string) => t(refused?.retry ? 'platform.retry' : key),
  };
}
