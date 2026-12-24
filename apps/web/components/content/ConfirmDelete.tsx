'use client';

/**
 * Web · components/content/ConfirmDelete.tsx
 * Delete, asked once, with the refusal shown where the question was.
 *
 * A refusal here is usually an instruction — a blog that still has posts says
 * how many and what to do about them — so it stays in the dialog instead of
 * closing it and leaving a banner behind the reader's back.
 * Layer: web.
 */

import { useState, useTransition, type ReactNode } from 'react';

import { Banner, BlockStack, Modal, Text, useTranslate } from '@deservefirst/ui';

import type { ContentResult } from '../../lib/content-admin';
import { attempt } from '../../lib/content-attempt';
import type { MenuLinkKind } from '../../lib/menu-items-to';
import { MenuItemsTo } from './MenuItemsTo';
import { useRefusalText, type Refusal } from './SaveFrame';
import { contentWasEdited } from './use-fresh-list';

export function ConfirmDelete({
  open,
  title,
  body,
  linked,
  run,
  onClose,
  onDone,
  remedy,
  children,
}: {
  open: boolean;
  title: string;
  body: string;
  /** What is being deleted, so the question can name the menus that lead to it. */
  linked?: { readonly target: MenuLinkKind; readonly id: string | undefined };
  run(): Promise<ContentResult<unknown>>;
  onClose(): void;
  onDone(): void;
  /** A way out of a refusal, offered under it. Pressing Delete again uses it. */
  remedy?(refusal: Refusal): ReactNode;
  /** What else there is to decide, under the question. */
  children?: ReactNode;
}) {
  const t = useTranslate();
  const text = useRefusalText();
  const [pending, startTransition] = useTransition();
  const [refusal, setRefusal] = useState<Refusal | null>(null);

  const close = () => {
    setRefusal(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      destructive
      title={title}
      onClose={close}
      primaryAction={{
        content: t('cms.delete.confirm'),
        loading: pending,
        disabled: pending,
        onAction: () =>
          startTransition(async () => {
            const result = await attempt(run);
            if (result.ok) {
              contentWasEdited();
              return onDone();
            }
            setRefusal(result);
          }),
      }}
      secondaryAction={{ content: t('cms.cancel'), onAction: close }}
    >
      <BlockStack gap="300">
        <div role="alert">
          {refusal ? (
            <Banner tone="critical" title={t('cms.delete.failed')}>
              <Text as="p">{text(refusal)}</Text>
            </Banner>
          ) : null}
        </div>
        {refusal && remedy ? remedy(refusal) : <Text as="p">{body}</Text>}
        {children}
        {open && linked?.id ? <MenuItemsTo target={linked.target} ids={[linked.id]} /> : null}
      </BlockStack>
    </Modal>
  );
}
