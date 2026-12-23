'use client';

/**
 * Web · components/content/SaveFrame.tsx
 * The save bar and the messages above every blog and page form.
 *
 * One frame, so a refusal reads the same way on all three: what went wrong, in
 * the reader's language, with everything they typed still on the screen. A
 * conflict is its own message because the answer is different — reload, which
 * loses the typing, so it says to copy it first.
 * Layer: web.
 */

import { Banner, BlockStack, Button, ContextualSaveBar, Text, useTranslate } from '@deservefirst/ui';
import type { ReactNode } from 'react';

import type { ContentResult } from '../../lib/content-admin';

export type Refusal = Pick<ContentResult<never>, 'error' | 'reason' | 'params' | 'field' | 'conflict'>;

/** The refusal in the reader's language, or the API's own sentence. */
export function useRefusalText(): (refusal: Refusal) => string {
  const t = useTranslate();
  return (refusal) =>
    refusal.reason ? t(refusal.reason, refusal.params) : (refusal.error ?? t('state.saveFailed'));
}

export function SaveFrame({
  dirty,
  saving,
  refusal,
  removed = [],
  readOnly = false,
  onSave,
  onDiscard,
  onReload,
  children,
}: {
  dirty: boolean;
  saving: boolean;
  refusal: Refusal | null;
  /** What the platform took out of the content when it saved. */
  removed?: readonly string[];
  /** Somebody who may look and not change. Said once, above the disabled form. */
  readOnly?: boolean;
  onSave(): void;
  onDiscard(): void;
  onReload(): void;
  children: ReactNode;
}) {
  const t = useTranslate();
  const text = useRefusalText();

  return (
    <BlockStack gap="400">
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
              ) : null}
            </BlockStack>
          </Banner>
        ) : null}
      </div>

      {readOnly ? (
        <Banner tone="info" title={t('cms.readOnly.title')}>
          <Text as="p">{t('cms.readOnly.body')}</Text>
        </Banner>
      ) : null}

      {removed.length > 0 ? (
        <Banner tone="warning" title={t('page.sanitised.title')}>
          <Text as="p">{t('page.sanitised.body', { removed: removed.join(', ') })}</Text>
        </Banner>
      ) : null}

      {children}
    </BlockStack>
  );
}
