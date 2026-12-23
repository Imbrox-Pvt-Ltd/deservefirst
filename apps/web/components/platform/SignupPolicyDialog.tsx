'use client';

/**
 * Web · components/platform/SignupPolicyDialog.tsx
 * Who may create an account: anyone, or invited people.
 *
 * Native radios, as in `ReleaseStateChooser`, and saved with a button: closing
 * or opening the platform to strangers should not happen on a stray click.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';

import { Banner, BlockStack, Modal, Text, useTranslate } from '@deservefirst/ui';

import { setSignupPolicy } from '../../app/actions/signup-policy';
import { unansweredKey } from '../../lib/content-attempt';
import type { SignupPolicy } from '../../lib/sign-in-methods';

const CHOICES: readonly SignupPolicy[] = ['anyone', 'invited'];

export function SignupPolicyDialog({ current, onClose }: { current: SignupPolicy; onClose: () => void }) {
  const t = useTranslate();
  const router = useRouter();
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [chosen, setChosen] = useState(current);
  const [failure, setFailure] = useState<{
    message: string;
    messageValues?: Readonly<Record<string, string | number>>;
  } | null>(null);

  const save = () =>
    startTransition(async () => {
      const result = await setSignupPolicy(chosen).catch((error: unknown) => ({
        ok: false as const,
        message: unansweredKey(error),
      }));
      if (!result.ok) {
        setFailure(result);
        return;
      }
      onClose();
      router.refresh();
    });

  return (
    <Modal
      open
      title={t('platform.signup.title')}
      onClose={onClose}
      primaryAction={{
        content: t('platform.signup.save'),
        onAction: save,
        loading: pending,
        disabled: pending || chosen === current,
      }}
      secondaryAction={{ content: t('platform.cancel'), onAction: onClose, disabled: pending }}
    >
      <BlockStack gap="300">
        {failure ? (
          <Banner tone="critical" title={t('state.actionFailed')}>
            <Text as="p">{t(failure.message, failure.messageValues)}</Text>
          </Banner>
        ) : null}
        <fieldset className="df-opchoice" disabled={pending} aria-label={t('platform.signup.title')}>
          {CHOICES.map((choice) => (
            <label key={choice} htmlFor={`${id}-${choice}`}>
              <input
                type="radio"
                id={`${id}-${choice}`}
                name={id}
                checked={chosen === choice}
                aria-labelledby={`${id}-${choice}-name`}
                aria-describedby={`${id}-${choice}-help`}
                onChange={() => setChosen(choice)}
              />
              <BlockStack>
                <span id={`${id}-${choice}-name`}>
                  <Text fontWeight="medium">{t(`platform.signup.${choice}`)}</Text>
                </span>
                <span id={`${id}-${choice}-help`}>
                  <Text tone="subdued" variant="bodySm">{t(`platform.signup.${choice}.help`)}</Text>
                </span>
              </BlockStack>
            </label>
          ))}
        </fieldset>
      </BlockStack>
    </Modal>
  );
}
