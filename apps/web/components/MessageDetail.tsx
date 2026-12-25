'use client';

/**
 * Web · components/MessageDetail.tsx
 * One contact message: who wrote, when, from which page, and what they said.
 *
 * What a visitor typed is only ever text here, never markup. An answer is
 * written in the reader's own mail program. A subscriber is shown here too: an
 * address, when and where it was left, and the way to remove it for good.
 * Layer: web.
 */

import {
  Badge, Banner, BlockStack, Card, enumLabel, Modal, Page, Text, toast, useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';

import { deleteMessage, markMessage, type MessageResult } from '../app/actions/messages';
import { mailto } from '../lib/mailto';
import { subscribersPath, type MessageDto } from '../lib/messages';

export function MessageDetail({
  handle,
  message,
  receivedAt,
  canManage,
}: {
  handle: string;
  message: MessageDto;
  receivedAt: string;
  /** Whether they may delete. The API decides again. */
  canManage: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [status, setStatus] = useState(message.status);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const subscriber = message.status === 'subscribed';
  const list = subscriber ? subscribersPath(handle) : `/store/${handle}/messages`;

  /** A write that got no answer is a refusal too; the message stays on screen. */
  const attempt = (write: Promise<MessageResult>): Promise<MessageResult> =>
    write.catch(() => ({ ok: false, error: 'messages.failed' }));

  // Opened, so read. Once only: "Mark as unread" must not be undone by this.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (message.status !== 'new') return;
    void attempt(markMessage(handle, message.id, 'read')).then((result) => {
      // Not worth a warning: the message is here, and it simply stays unread.
      if (result.ok) setStatus('read');
    });
  }, [handle, message.id, message.status]);

  const run = (write: () => Promise<MessageResult>, done: () => void) =>
    startTransition(async () => {
      setError(null);
      const result = await attempt(write());
      setConfirming(false);
      if (result.ok) done();
      else setError(result.error);
    });

  return (
    <Page
      title={subscriber ? message.email : t('messages.detail.title', { name: message.name ?? message.email })}
      titleMetadata={
        <Badge tone={status === 'new' ? 'attention' : undefined}>
          {subscriber ? t('subscribers.badge') : enumLabel(t, 'messages.status', status)}
        </Badge>
      }
      backAction={{ content: t('messages.title'), url: list }}
      primaryAction={
        subscriber
          ? undefined
          : { content: t('messages.action.reply'), url: mailto(message.email, t('messages.reply.subject')) }
      }
      secondaryActions={
        subscriber
          ? []
          : [
              status === 'new'
                ? {
                    content: t('messages.action.read'),
                    disabled: pending,
                    onAction: () => run(() => markMessage(handle, message.id, 'read'), () => setStatus('read')),
                  }
                : {
                    content: t('messages.action.unread'),
                    disabled: pending,
                    // Back to the list, because staying here would be reading it.
                    onAction: () => run(() => markMessage(handle, message.id, 'new'), () => router.push(list)),
                  },
            ]
      }
      moreActions={
        canManage
          ? [
              {
                content: t(subscriber ? 'subscribers.action.delete' : 'messages.action.delete'),
                destructive: true,
                disabled: pending,
                onAction: () => setConfirming(true),
              },
            ]
          : []
      }
    >
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical">
            <Text as="p">{t(error)}</Text>
          </Banner>
        ) : null}

        <Card>
          <BlockStack gap="300">
            <div style={{ overflowWrap: 'anywhere' }}>
              {message.name ? <Text as="p">{message.name}</Text> : null}
              <Text as="p">{message.email}</Text>
              <Text as="p" tone="subdued">
                {receivedAt}
              </Text>
              {message.sourcePath ? (
                <Text as="p" tone="subdued">
                  {t('messages.detail.page', { page: message.sourcePath })}
                </Text>
              ) : null}
            </div>
            {subscriber ? null : (
              <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{message.body}</div>
            )}
          </BlockStack>
        </Card>
      </BlockStack>

      <Modal
        open={confirming}
        destructive
        title={t(subscriber ? 'subscribers.delete.title' : 'messages.delete.title')}
        onClose={() => setConfirming(false)}
        secondaryAction={{ content: t('messages.delete.cancel'), onAction: () => setConfirming(false) }}
        primaryAction={{
          content: t(subscriber ? 'subscribers.action.delete' : 'messages.action.delete'),
          loading: pending,
          disabled: pending,
          onAction: () => run(() => deleteMessage(handle, message.id), () => {
            toast(t(subscriber ? 'subscribers.deleted' : 'messages.deleted'));
            router.push(list);
          }),
        }}
      >
        <Text as="p">{t(subscriber ? 'subscribers.delete.body' : 'messages.delete.body')}</Text>
      </Modal>
    </Page>
  );
}
