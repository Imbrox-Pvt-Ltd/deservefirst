'use client';

/**
 * Web · components/account/TwoStepSettings.tsx
 * Turning two-step authentication on and off.
 *
 * The recovery codes are shown ONCE and the screen says so before showing them,
 * not after. Somebody who reads "save these" underneath a list they have
 * already scrolled past has been told too late.
 * Layer: web.
 */

import { useState } from 'react';

import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  InlineStack,
  Text,
  TextField,
  useAction,
  useTranslate,
} from '@deservefirst/ui';

import {
  beginMfaEnrolment,
  confirmMfaEnrolment,
  disableMfa,
  regenerateRecoveryCodes,
} from '../../app/actions/security';

/**
 * `disabling` and `regenerating` are separate states even though both ask for
 * the password. Sharing one meant "New recovery codes" opened the same prompt
 * as "Turn off" and the confirm button turned two-step OFF — the exact opposite
 * of what was pressed.
 */
type Phase = 'idle' | 'enrolling' | 'codes' | 'disabling' | 'regenerating';

export function TwoStepSettings({ enabled: initiallyEnabled }: { enabled: boolean }) {
  const t = useTranslate();
  const [enabled, setEnabled] = useState(initiallyEnabled);
  const [phase, setPhase] = useState<Phase>('idle');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codes, setCodes] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const begin = useAction(async () => {
    const result = await beginMfaEnrolment();
    if (!result.ok) return setError(result.error ?? t('state.actionFailed'));
    setSecret(result.secret ?? '');
    setError(null);
    setPhase('enrolling');
  });

  const confirm = useAction(async () => {
    const result = await confirmMfaEnrolment(code);
    if (!result.ok) return setError(result.error ?? t('state.code.rejected'));
    setCodes(result.recoveryCodes ?? []);
    setEnabled(true);
    setCode('');
    setError(null);
    setPhase('codes');
  });

  const turnOff = useAction(async () => {
    const result = await disableMfa(password);
    if (!result.ok) return setError(result.error ?? t('state.actionFailed'));
    setEnabled(false);
    setPassword('');
    setError(null);
    setPhase('idle');
  });

  const newCodes = useAction(async () => {
    const result = await regenerateRecoveryCodes(password);
    if (!result.ok) return setError(result.error ?? t('state.actionFailed'));
    setCodes(result.recoveryCodes ?? []);
    setPassword('');
    setError(null);
    setPhase('codes');
  });

  return (
    <Card padding="600">
      <BlockStack gap="500">
        <InlineStack align="space-between" blockAlign="start">
          <BlockStack gap="100">
            <Text as="h2" variant="headingMd">
              {t('twoStep.title')}
            </Text>
            <Text as="p" variant="bodyMd" tone="subdued">
              {t('twoStep.subtitle')}
            </Text>
          </BlockStack>
          <Badge tone={enabled ? 'success' : 'neutral'}>{enabled ? t('twoStep.on') : t('twoStep.off')}</Badge>
        </InlineStack>

        {error ? <Banner tone="critical">{error}</Banner> : null}

        {phase === 'codes' ? (
          <BlockStack gap="300">
            {/* Said BEFORE the list, not under it. */}
            <Banner tone="warning" title={t('twoStep.codes.saveNow')}>
              {t('twoStep.codes.warning')}
            </Banner>
            <Box background="surfaceSecondary" padding="400" borderRadius="200">
              <BlockStack gap="100">
                {codes.map((recovery) => (
                  <Text key={recovery} as="p" variant="bodyMd">
                    {recovery}
                  </Text>
                ))}
              </BlockStack>
            </Box>
            <InlineStack>
              <Button variant="primary" onClick={() => setPhase('idle')}>
                {t('twoStep.codes.saved')}
              </Button>
            </InlineStack>
          </BlockStack>
        ) : null}

        {phase === 'enrolling' ? (
          <BlockStack form gap="400">
            <Text as="p" variant="bodyMd">
              {t('twoStep.enrol.help')}
            </Text>
            {/**
             * The key as text rather than only a QR image. Somebody setting this
             * up on the same device that shows it cannot photograph its own
             * screen, and a QR is unreadable to anyone using a screen reader.
             */}
            <Box background="surfaceSecondary" padding="400" borderRadius="200">
              <Text as="p" variant="bodyMd" breakWord>
                {secret}
              </Text>
            </Box>
            <TextField
              label={t('twoStep.field.code')}
              value={code}
              inputMode="numeric"
              autoComplete="one-time-code"
              onChange={setCode}
            />
            <InlineStack gap="200">
              <Button submit variant="primary" loading={confirm.pending} onClick={() => void confirm.run()}>
                {t('twoStep.turnOn')}
              </Button>
              <Button onClick={() => { setPhase('idle'); setError(null); }}>{t('twoStep.cancel')}</Button>
            </InlineStack>
          </BlockStack>
        ) : null}

        {phase === 'disabling' || phase === 'regenerating' ? (
          <BlockStack form gap="400">
            <Text as="p" variant="bodyMd">
              {phase === 'disabling'
                ? 'Enter your password to turn two-step off.'
                : 'Enter your password to issue new recovery codes. The old ones stop working.'}
            </Text>
            <TextField
              label={t('twoStep.field.password')}
              type="password"
              value={password}
              autoComplete="current-password"
              onChange={setPassword}
            />
            <InlineStack gap="200">
              {phase === 'disabling' ? (
                <Button submit tone="critical" loading={turnOff.pending} onClick={() => void turnOff.run()}>
                  {t('twoStep.turnOff')}
                </Button>
              ) : (
                <Button
                  submit
                  variant="primary"
                  loading={newCodes.pending}
                  onClick={() => void newCodes.run()}
                >
                  {t('twoStep.codes.issue')}
                </Button>
              )}
              <Button onClick={() => { setPhase('idle'); setError(null); setPassword(''); }}>
                {t('twoStep.cancel')}
              </Button>
            </InlineStack>
          </BlockStack>
        ) : null}

        {phase === 'idle' ? (
          <InlineStack gap="200">
            {enabled ? (
              <>
                <Button tone="critical" onClick={() => setPhase('disabling')}>
                  {t('twoStep.turnOff')}
                </Button>
                <Button onClick={() => setPhase('regenerating')}>{t('twoStep.codes.new')}</Button>
              </>
            ) : (
              <Button variant="primary" loading={begin.pending} onClick={() => void begin.run()}>
                {t('twoStep.turnOn')}
              </Button>
            )}
          </InlineStack>
        ) : null}
      </BlockStack>
    </Card>
  );
}
