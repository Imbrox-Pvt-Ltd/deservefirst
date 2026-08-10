'use client';

/**
 * Web · components/ErrorState.tsx
 * Failure UI shared by every screen. A client component because the design
 * system relies on React context, which server components cannot provide.
 * Layer: web.
 */

import {
  Banner,
  Page,
  useTranslate,
} from '@deservefirst/ui';

export function ErrorState({
  title,
  pageTitle,
  message,
  hint,
  tone = 'critical',
  backUrl,
}: {
  title: string;
  pageTitle: string;
  message: string;
  hint?: string;
  tone?: 'critical' | 'warning';
  backUrl?: string;
}) {
  const t = useTranslate();

  /**
   * A translation key if it is one, and the string itself otherwise.
   *
   * **B38-002.** The two Theme strings this unblocks live in SERVER
   * components, where `useTranslate` — a client hook — cannot be called. Batch
   * 38 recorded that as a real limit and left them, which was honest but not
   * the end of it: this component is already `'use client'`, so the
   * translation can happen HERE, one level down, and the server page passes a
   * key instead of a sentence.
   *
   * Tolerating both is what makes that possible without touching 52 callers.
   * A caller still passing English gets English — `t()` returns the key it was
   * given when there is no entry, so a sentence with spaces in it comes back
   * unchanged — and a caller passing `themes.loadFailed` gets the merchant's
   * language. The same shape `sectionTitle` uses for settings pages.
   */
  const text = (value: string) => t(value);

  return (
    <Page
      title={text(pageTitle)}
      backAction={backUrl ? { content: t('common.back'), url: backUrl } : undefined}
    >
      <Banner tone={tone} title={text(title)}>
        <p>{text(message)}</p>
        {hint && <p>{text(hint)}</p>}
      </Banner>
    </Page>
  );
}
