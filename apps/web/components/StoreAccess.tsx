'use client';

/**
 * Web · components/StoreAccess.tsx
 * Opening the store to everybody or making it private, and what a private
 * store asks and tells its visitors.
 *
 * Its buttons save by themselves, apart from the page's own Save: changing who
 * can see the whole store must never happen along with a home page title.
 * Layer: web.
 */

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  InlineStack,
  Modal,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { saveStoreAccess } from '../app/actions/store-access';
import type { StoreAccessDto } from '../lib/store-access';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

const PASSWORD_MAX = 100;
const MESSAGE_MAX = 1000;

/** What each change says before it is made. */
const QUESTIONS = {
  open: {
    title: 'access.confirm.open.title',
    body: 'access.confirm.open.body',
    action: 'access.confirm.open.action',
  },
  private: {
    title: 'access.confirm.private.title',
    body: 'access.confirm.private.body',
    action: 'access.confirm.private.action',
  },
  removePassword: {
    title: 'access.confirm.removePassword.title',
    body: 'access.confirm.removePassword.body',
    action: 'access.confirm.removePassword.action',
  },
} as const;

type Change = Omit<Parameters<typeof saveStoreAccess>[1], 'expectedVersion'>;

export function StoreAccess({
  handle,
  access,
}: {
  readonly handle: string;
  readonly access: StoreAccessDto;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState(access.message ?? '');
  const [asking, setAsking] = useState<keyof typeof QUESTIONS | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'critical'; text: string } | null>(null);
  const [pending, startTransition] = useFormWork((text) => {
    // The sentence is on the page, under the question that was just answered.
    setAsking(null);
    setNotice({ tone: 'critical', text });
  });

  const isOpen = access.state === 'open';
  const newMessage = message.trim() !== (access.message ?? '');
  const question = QUESTIONS[asking ?? 'open'];
  const dirty = password !== '' || newMessage;
  // The password lives in this field only. It survives a failed save, and is
  // written nowhere a later visit to the page could bring it back from.
  useUnsavedChanges(dirty);

  const save = (change: Change, done: string) =>
    startTransition(async () => {
      const result = await saveStoreAccess(handle, { ...change, expectedVersion: access.version });
      setAsking(null);
      setNotice(
        result.ok
          ? { tone: 'success', text: t(done) }
          : {
              tone: 'critical',
              text: result.reason
                ? t(result.reason, result.params ?? {})
                : (result.error ?? t('state.saveFailed')),
            },
      );
      if (!result.ok) return;
      if (change.password !== undefined) setPassword('');
      router.refresh();
    });

  // Whatever is typed goes with it, so closing a store never leaves behind the
  // password it was closed with.
  const typed: Change = {
    ...(password === '' ? {} : { password }),
    ...(newMessage ? { message } : {}),
  };

  return (
    <div id="store-access" style={{ scrollMarginTop: 80 }}>
      <Card>
        <BlockStack gap="400">
          <InlineStack gap="200" blockAlign="center">
            <Text as="h2" variant="headingMd">
              {t('access.heading')}
            </Text>
            <Badge tone={isOpen ? 'success' : 'attention'}>
              {t(isOpen ? 'access.state.open' : 'access.state.private')}
            </Badge>
          </InlineStack>

          {notice ? (
            <Banner tone={notice.tone} onDismiss={() => setNotice(null)}>
              <Text as="p">{notice.text}</Text>
            </Banner>
          ) : null}

          <BlockStack gap="200">
            <Text as="p">
              {t(
                isOpen
                  ? 'access.now.open'
                  : access.hasPassword
                    ? 'access.now.password'
                    : 'access.now.noPassword',
              )}
            </Text>
            <Text as="p" tone="subdued" variant="bodySm">
              {t(isOpen ? 'access.also.open' : 'access.also.private')}
            </Text>
            {isOpen ? null : <Text as="p">{t('access.files')}</Text>}
          </BlockStack>

          <InlineStack>
            <Button
              variant={isOpen ? undefined : 'primary'}
              disabled={pending}
              onClick={() => setAsking(isOpen ? 'private' : 'open')}
            >
              {t(isOpen ? 'access.close' : 'access.open')}
            </Button>
          </InlineStack>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (dirty && !pending) save(typed, 'state.saved');
            }}
          >
            <BlockStack gap="300">
              <TextField
                type="password"
                autoComplete="new-password"
                label={t(access.hasPassword ? 'access.password.change' : 'access.password.set')}
                value={password}
                maxLength={PASSWORD_MAX}
                onChange={setPassword}
                helpText={t(access.hasPassword ? 'access.password.changeHelp' : 'access.password.help')}
              />
              <TextField
                label={t('access.message.label')}
                autoComplete="off"
                multiline={3}
                value={message}
                maxLength={MESSAGE_MAX}
                onChange={setMessage}
                helpText={t('access.message.help')}
              />
              <InlineStack gap="200">
                <Button submit loading={pending} disabled={!dirty || pending}>
                  {t('access.save')}
                </Button>
                {access.hasPassword ? (
                  <Button
                    variant="tertiary"
                    disabled={pending}
                    onClick={() => setAsking('removePassword')}
                  >
                    {t('access.password.remove')}
                  </Button>
                ) : null}
              </InlineStack>
            </BlockStack>
          </form>
        </BlockStack>
      </Card>

      <Modal
        open={asking !== null}
        title={t(question.title)}
        onClose={() => setAsking(null)}
        primaryAction={{
          content: t(question.action),
          loading: pending,
          onAction: () => {
            if (asking === 'open') save({ ...typed, state: 'open' }, 'access.done.open');
            if (asking === 'private') save({ ...typed, state: 'private' }, 'access.done.private');
            if (asking === 'removePassword') save({ password: null }, 'access.done.removePassword');
          },
        }}
        secondaryAction={{ content: t('preferences.cancel'), onAction: () => setAsking(null) }}
      >
        <BlockStack gap="200">
          <Text as="p">
            {t(
              asking === 'private' && !access.hasPassword && password === ''
                ? 'access.confirm.private.noPassword'
                : question.body,
            )}
          </Text>
          {asking === 'private' ? <Text as="p">{t('access.files')}</Text> : null}
        </BlockStack>
      </Modal>
    </div>
  );
}
