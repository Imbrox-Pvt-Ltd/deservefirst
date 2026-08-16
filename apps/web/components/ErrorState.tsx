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
  resource,
  tone = 'critical',
  backUrl,
}: {
  title: string;
  pageTitle: string;
  message: string;
  hint?: string;
  /**
   * The thing that could not be loaded, as a KEY (**B76-001**).
   *
   * Fifty-five routes drew this component with fifty-five English sentences —
   * `Could not load redirects`, `Could not load this transfer` — which is the
   * same defect fifty-five times and, worse, fifty-five places for the wording
   * to drift. There is ONE sentence now (`error.load`) and this names the noun
   * that goes in it.
   *
   * It is a key rather than a word because the noun has to be translated too,
   * and it is the ONE nested translation this codebase allows: a NOUN PHRASE,
   * never a sentence. The phrase carries its own article — `les redirections`,
   * `ce produit` — because French agreement is decided by the noun, and a
   * sentence that assembled `les` + noun would be wrong the first time it met
   * a feminine one. Not a `{param}` carrying platform English (**B58-005**):
   * both halves come from the catalogue in the reader's own language.
   */
  readonly resource?: string;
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
  const text = (value: string) => (resource ? t(value, { resource: t(resource) }) : t(value));

  return (
    <Page
      title={text(pageTitle)}
      backAction={backUrl ? { content: t('common.back'), url: backUrl } : undefined}
    >
      <Banner tone={tone} title={text(title)}>
        {/**
         * The runtime's own words, deliberately NOT translated.
         *
         * `message` carries what the failure actually said — `fetch failed`, a
         * status line, a stack's first sentence. That is diagnostic detail, the
         * same thing a refusal's `detail` is on the wire (§4.9.4): written for
         * whoever is fixing it, not for the merchant, who is told what happened
         * by the title and what to do by the hint. A caller that passes a KEY
         * here gets it translated like anything else — which is what the
         * not-found screens do.
         */}
        <p>{text(message)}</p>
        {hint && <p>{text(hint)}</p>}
      </Banner>
    </Page>
  );
}
