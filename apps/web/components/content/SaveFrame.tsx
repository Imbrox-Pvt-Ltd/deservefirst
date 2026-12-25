'use client';

/**
 * Web · components/content/SaveFrame.tsx
 * The save bar and the messages above every blog and page form.
 *
 * One frame, so a refusal reads the same way on all three: what went wrong, in
 * the reader's language, with everything they typed still on the screen, stuck
 * to the save bar so it is seen from the bottom of a long post. A conflict is
 * its own message because the answer is different — reload, which loses the
 * typing, so it says to copy it first.
 * Layer: web.
 */

import {
  Banner, BlockStack, Button, ContextualSaveBar, InlineStack, Text, useTranslate,
} from '@deservefirst/ui';
import { useParams, usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import type { ContentResult, LockedReach } from '../../lib/content-admin';
import type { OutOfDate } from './use-after-save';

export type Refusal = Pick<ContentResult<never>, 'error' | 'reason' | 'params' | 'field' | 'conflict'> & {
  /** What was refused, when it was not Save. */
  readonly again?: () => void;
};

/** Refusals that signing in again, in another tab, may put right. */
const SIGN_IN = new Set(['cms.save.signedOut', 'cms.save.otherStore', 'cms.save.unreadable']);

/** The refusal in the reader's language, or the API's own sentence. */
export function useRefusalText(): (refusal: Refusal) => string {
  const t = useTranslate();
  return (refusal) =>
    refusal.reason ? t(refusal.reason, refusal.params) : (refusal.error ?? t('state.saveFailed'));
}

/** Said once, above a form somebody may look at and not change. */
export function ReadOnlyNote({ locked }: { readonly locked?: LockedReach }) {
  const t = useTranslate();
  return (
    <Banner tone="info" title={t('cms.readOnly.title')}>
      <Text as="p">{t(locked ? `content.live.${locked}` : 'cms.readOnly.body')}</Text>
    </Banner>
  );
}

export function SaveFrame({
  dirty,
  saving,
  refusal,
  outOfDate = null,
  removed = [],
  readOnly = false,
  locked,
  remedy,
  onSave,
  onDiscard,
  onReload,
  children,
}: {
  dirty: boolean;
  saving: boolean;
  refusal: Refusal | null;
  /** Saved, but the rest of the screen could not be read again. */
  outOfDate?: OutOfDate | null;
  /** What the platform took out of the content when it saved. */
  removed?: readonly string[];
  /** Somebody who may look and not change. Said once, above the disabled form. */
  readOnly?: boolean;
  /** Why, when it is this record and not the content as a whole. */
  locked?: LockedReach;
  /** A way on from a refusal that pressing Save again cannot settle. */
  remedy?: { readonly content: string; onAction(): void };
  onSave(): void;
  onDiscard(): void;
  onReload(): void;
  children: ReactNode;
}) {
  const t = useTranslate();
  const text = useRefusalText();
  const handle = String(useParams().handle ?? '');
  const path = usePathname();

  /** Nothing to correct in the form: the same request may simply work now. */
  const retry = (again: () => void, reason?: string) => (
    <InlineStack gap="300" blockAlign="center">
      <Button size="slim" disabled={saving} onClick={again}>
        {t('cms.tryAgain')}
      </Button>
      {reason && SIGN_IN.has(reason) ? (
        <a href={`/enter/${handle}?returnPath=${encodeURIComponent(path)}`} target="_blank" rel="noreferrer">
          {t('cms.signIn')}
        </a>
      ) : null}
    </InlineStack>
  );

  return (
    <div>
      {/* Under the save bar, which floats over the top of the page. */}
      <div style={{ position: 'sticky', insetBlockStart: dirty ? 56 : 8, zIndex: 30, marginBlockEnd: refusal || outOfDate ? 16 : 0 }}>
      {dirty ? (
        <ContextualSaveBar
          saveAction={{ onAction: onSave, loading: saving, disabled: saving }}
          discardAction={{ onAction: onDiscard }}
        />
      ) : null}

      <div role="alert">
        {refusal ? (
          <Banner
            tone={refusal.conflict ? 'warning' : 'critical'}
            title={t(refusal.conflict ? 'cms.conflict.title' : 'state.saveFailed')}
          >
            <BlockStack gap="200">
              <Text as="p">{text(refusal)}</Text>
              {refusal.conflict ? (
                <>
                  <Text as="p">{t('cms.conflict.body')}</Text>
                  <div>
                    <Button size="slim" onClick={onReload}>
                      {t('page.reload')}
                    </Button>
                  </div>
                </>
              ) : remedy ? (
                <div>
                  <Button size="slim" disabled={saving} onClick={remedy.onAction}>
                    {remedy.content}
                  </Button>
                </div>
              ) : refusal.field && refusal.field !== 'seo' && !refusal.again ? null : (
                retry(refusal.again ?? onSave, refusal.reason)
              )}
            </BlockStack>
          </Banner>
        ) : null}
        {outOfDate && !refusal ? (
          <Banner tone="warning" title={t('cms.outOfDate.title')}>
            <BlockStack gap="200">
              <Text as="p">{text(outOfDate.refusal)}</Text>
              {retry(outOfDate.again, outOfDate.refusal.reason)}
            </BlockStack>
          </Banner>
        ) : null}
      </div>
      </div>

      <BlockStack gap="400">
        {readOnly ? <ReadOnlyNote locked={locked} /> : null}

        {removed.length > 0 ? (
          <Banner tone="warning" title={t('page.sanitised.title')}>
            <Text as="p">{t('page.sanitised.body', { removed: removed.join(', ') })}</Text>
          </Banner>
        ) : null}

        {children}
      </BlockStack>
    </div>
  );
}
