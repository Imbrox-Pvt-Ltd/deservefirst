'use client';

/**
 * Web · components/StoreAccess.tsx
 * Opening the store to everybody or making it private, and what a private
 * store asks and tells its visitors.
 *
 * Opening and closing save by themselves, after a question: that must never
 * happen along with a home page title. The password and the message are fields
 * like the others and are saved by the page's one bar.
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
  toast,
  useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { saveStoreAccess } from '../app/actions/store-access';
import type { StoreAccessDto } from '../lib/store-access';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';
import { useSharedSave } from './shared-save';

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
  /** Why it was not saved. */
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork((text) => {
    // The sentence is on the page, under the question that was just answered.
    setAsking(null);
    setNotice(text);
  });

  const isOpen = access.state === 'open';
  const newMessage = message.trim() !== (access.message ?? '');
  const question = QUESTIONS[asking ?? 'open'];
  const dirty = password !== '' || newMessage;
  // The password lives in this field only. It survives a failed save, and is
  // written nowhere a later visit to the page could bring it back from.
  useUnsavedChanges(dirty);

  const send = async (change: Change): Promise<boolean> => {
    const result = await saveStoreAccess(handle, { ...change, expectedVersion: access.version });
    if (!result.ok) {
      setNotice(result.reason ? t(result.reason, result.params ?? {}) : (result.error ?? t('state.saveFailed')));
      return false;
    }
    setNotice(null);
    if (change.password !== undefined) setPassword('');
    router.refresh();
    return true;
  };

  const save = (change: Change, done: string) =>
    startTransition(async () => {
      const taken = await send(change);
      setAsking(null);
      if (taken) toast(t(done));
    });

  // Whatever is typed goes with it, so closing a store never leaves behind the
  // password it was closed with.
  const typed: Change = {
    ...(password === '' ? {} : { password }),
    ...(newMessage ? { message } : {}),
  };

  const submit = useSharedSave(dirty, {
    save: () => send(typed),
    discard: () => {
      setPassword('');
      setMessage(access.message ?? '');
      setNotice(null);
    },
  });

  return (
    <div id="store-access" style={{ scrollMarginTop: 80 }}>
      <Card
        title={t('access.heading')}
        actions={
          <Badge tone={isOpen ? 'success' : 'attention'}>
            {t(isOpen ? 'access.state.open' : 'access.state.private')}
          </Badge>
        }
      >
        <BlockStack gap="400">
          {notice ? (
            <Banner tone="critical" onDismiss={() => setNotice(null)}>
              <Text as="p">{notice}</Text>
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
              if (dirty && !pending) submit();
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
              {access.hasPassword ? (
                <InlineStack>
                  <Button
                    variant="tertiary"
                    disabled={pending}
                    onClick={() => setAsking('removePassword')}
                  >
                    {t('access.password.remove')}
                  </Button>
                </InlineStack>
              ) : null}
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
