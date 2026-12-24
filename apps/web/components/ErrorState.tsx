'use client';

/**
 * Web · components/ErrorState.tsx
 * Failure UI shared by every screen. A client component because the design
 * system relies on React context, which server components cannot provide.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useTransition, type ComponentProps } from 'react';

import {
  Banner,
  Page,
  useTranslate,
} from '@deservefirst/ui';

import { namedValues } from '../lib/declared-words';
import { EnterAgain } from './EnterAgain';
import { SectionNotAvailable } from './SectionNotAvailable';

/** The two refusals that mean a module is switched off, for everybody or here. */
const MODULE_OFF = new Set(['access.denied.moduleDisabledPlatform', 'access.denied.moduleDisabledStore']);

/** With "Try again", for when nobody answered. By itself, because only then is there a page to ask for again. */
function AskAgain(banner: ComponentProps<typeof Banner>) {
  const router = useRouter();
  const t = useTranslate();
  const [pending, startTransition] = useTransition();
  return (
    <Banner
      {...banner}
      action={{
        content: t(pending ? 'platform.retrying' : 'platform.retry'),
        onAction: () => startTransition(() => router.refresh()),
      }}
    />
  );
}

export function ErrorState({
  title,
  pageTitle,
  message,
  messageValues,
  hint,
  resource,
  tone = 'critical',
  backUrl,
  unanswered,
}: {
  title: string;
  pageTitle: string;
  message: string;
  /**
   * Values for `message` when it is a key (**B77-001**).
   *
   * Separate from `resource`, which belongs to the title's sentence: a refusal
   * names a permission or a module, and those are the merchant's to read and
   * quote, not the title's to interpolate.
   */
  readonly messageValues?: Readonly<Record<string, string | number>>;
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
  /** From `refusal(error)`: the API said nothing, so asking again may help. */
  readonly unanswered?: boolean;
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

  // Waiting does not give anybody a right they do not have.
  const refused = message.startsWith('access.denied.');

  // The page belongs to a store that is no longer the open one, and has nothing to lose.
  if (message === 'error.otherStore') return <EnterAgain />;

  const Said = unanswered ? AskAgain : Banner;

  // Nothing failed and nothing is wrong with the link, so it is not drawn as an error.
  if (MODULE_OFF.has(message)) return <SectionNotAvailable titleKey={pageTitle} />;

  return (
    <Page
      title={text(pageTitle)}
      backAction={backUrl ? { content: t('common.back'), url: backUrl } : undefined}
    >
      <Said tone={tone} title={text(title)}>
        {/**
         * The runtime's own words, deliberately NOT translated.
         *
         * Two audiences, told apart by what the API sent (**B77-001**).
         *
         * When the envelope carries a `reason`, this is that KEY and the
         * merchant reads a sentence in their own language — a refused
         * permission, an expired support session, a module their plan does not
         * include. When it does not, this is what the failure actually said
         * — `fetch failed`, a status line — which is diagnostic detail written
         * for whoever is fixing it, and passing it through untranslated is
         * Batch 77's decision, not an oversight.
         *
         * `refusal(error)` in `lib/api.ts` picks between them, so no screen has
         * to know which kind it is holding.
         */}
        <p>{t(message, namedValues(t, messageValues))}</p>
        {hint && !(refused && hint === 'error.hint.temporary') && <p>{text(hint)}</p>}
      </Said>
    </Page>
  );
}
