'use client';

/**
 * Web · components/CommentDetail.tsx
 * One comment: what was written, where, the decisions still open to a
 * moderator, and the ones already taken.
 * Layer: web.
 */

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  enumLabel,
  InlineStack,
  Link,
  Modal,
  Page,
  Text,
  useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { moderateComment } from '../app/actions/comments';
import { COMMENT_TONE, type CommentAction, type CommentDetailDto, type CommentStatus } from '../lib/comments';
import { useFormWork } from './platform/use-form-work';

/** There is no way back from approved to not approved: spam or delete it. */
const OPEN_ACTIONS: Record<CommentStatus, readonly ('approve' | 'spam' | 'not_spam')[]> = {
  pending: ['approve', 'spam'],
  published: ['spam'],
  spam: ['not_spam'],
  removed: [],
};

const ACTION_LABEL = {
  approve: 'comments.action.approve',
  spam: 'comments.action.spam',
  not_spam: 'comments.action.notSpam',
} as const;

function doneMessage(action: CommentAction, status: CommentStatus): string {
  if (action === 'approve') return 'comments.done.approve';
  if (action === 'spam') return 'comments.done.spam';
  return status === 'published' ? 'comments.done.notSpam.published' : 'comments.done.notSpam.pending';
}

export function CommentDetail({
  handle,
  comment,
  locale,
  canManage,
}: {
  handle: string;
  comment: CommentDetailDto;
  locale: string;
  canManage: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [current, setCurrent] = useState({ status: comment.status, version: comment.version });
  const [banner, setBanner] = useState<{ tone: 'success' | 'critical'; message: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useFormWork((message) => {
    setConfirming(false);
    setBanner({ tone: 'critical', message });
  });

  const list = `/store/${handle}/content/comments`;
  const statusLabel = (value: string) => enumLabel(t, 'comments.status', value);
  const when = (value: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(
      new Date(value),
    );

  const run = (action: CommentAction) =>
    startTransition(async () => {
      const result = await moderateComment(handle, comment.id, action, current.version);
      setConfirming(false);
      if (!result.ok) {
        setBanner({ tone: 'critical', message: result.error });
        return;
      }
      if (action === 'delete') {
        router.push(list);
        return;
      }
      setCurrent({ status: result.status, version: result.version });
      setBanner({ tone: 'success', message: doneMessage(action, result.status) });
      router.refresh();
    });

  return (
    <Page
      title={t('comments.detail.title', { name: comment.authorName })}
      titleMetadata={<Badge tone={COMMENT_TONE[current.status]}>{statusLabel(current.status)}</Badge>}
      backAction={{ url: list }}
    >
      <BlockStack gap="400">
        {banner ? (
          <Banner tone={banner.tone}>
            <Text as="p">{t(banner.message)}</Text>
          </Banner>
        ) : null}

        <Card>
          <BlockStack gap="300">
            <Text as="p" tone="subdued">
              {t('comments.author.withEmail', { name: comment.authorName, email: comment.authorEmail })}
              {' · '}
              {when(comment.createdAt)}
            </Text>
            <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{comment.body}</div>
            {canManage ? (
              <InlineStack gap="200">
                {OPEN_ACTIONS[current.status].map((action, index) => (
                  <Button
                    key={action}
                    variant={index === 0 && action !== 'spam' ? 'primary' : undefined}
                    disabled={pending}
                    onClick={() => run(action)}
                  >
                    {t(ACTION_LABEL[action])}
                  </Button>
                ))}
                <Button tone="critical" disabled={pending} onClick={() => setConfirming(true)}>
                  {t('comments.action.deleteOne')}
                </Button>
              </InlineStack>
            ) : null}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingMd">
              {t('comments.column.post')}
            </Text>
            {comment.postTitle ? (
              <>
                <Text as="p">{comment.postTitle}</Text>
                <InlineStack gap="300">
                  <Link url={`/store/${handle}/content/articles/${comment.postId}`}>
                    {t('comments.detail.openPost')}
                  </Link>
                  {comment.postUrl ? (
                    <Link url={comment.postUrl} external>
                      {t('comments.detail.viewPost')}
                    </Link>
                  ) : null}
                </InlineStack>
              </>
            ) : (
              <Text as="p" tone="subdued">
                {t('comments.detail.postDeleted')}
              </Text>
            )}
            {comment.userAgent ? (
              <Text as="p" tone="subdued">
                {t('comments.detail.browser')}
                {' · '}
                {comment.userAgent}
              </Text>
            ) : null}
          </BlockStack>
        </Card>

        {comment.spam ? (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                {t('comments.check.title')}
              </Text>
              {comment.spam.reasons.length === 0 ? (
                <Text as="p">{t('comments.check.none')}</Text>
              ) : (
                <>
                  <Text as="p">
                    {t(comment.spam.spam ? 'comments.check.spam' : 'comments.check.clear', {
                      score: comment.spam.score,
                      threshold: comment.spam.threshold,
                    })}
                  </Text>
                  {comment.spam.reasons.map((reason) => (
                    <Text as="p" key={reason.rule}>
                      {t('comments.check.line', {
                        reason: t(`comments.check.rule.${reason.rule}`, { count: reason.count }),
                        points: reason.points,
                      })}
                    </Text>
                  ))}
                </>
              )}
            </BlockStack>
          </Card>
        ) : null}

        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingMd">
              {t('comments.detail.history')}
            </Text>
            {comment.history.map((entry) => (
              <Text as="p" key={entry.id}>
                {when(entry.at)}
                {' · '}
                {entry.from
                  ? t('comments.history.changed', {
                      from: statusLabel(entry.from),
                      to: statusLabel(entry.to ?? ''),
                    })
                  : t('comments.history.visitor')}
              </Text>
            ))}
          </BlockStack>
        </Card>
      </BlockStack>

      <Modal
        open={confirming}
        destructive
        title={t('comments.delete.title.one')}
        onClose={() => setConfirming(false)}
        secondaryAction={{ content: t('comments.delete.cancel'), onAction: () => setConfirming(false) }}
        primaryAction={{
          content: t('comments.delete.confirm'),
          loading: pending,
          disabled: pending,
          onAction: () => run('delete'),
        }}
      >
        <Text as="p">{t('comments.delete.body')}</Text>
      </Modal>
    </Page>
  );
}
