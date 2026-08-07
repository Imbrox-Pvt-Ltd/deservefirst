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
  const [enabled, setEnabled] = useState(initiallyEnabled);
  const [phase, setPhase] = useState<Phase>('idle');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codes, setCodes] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const begin = useAction(async () => {
    const result = await beginMfaEnrolment();
    if (!result.ok) return setError(result.error ?? 'Could not start setup');
    setSecret(result.secret ?? '');
    setError(null);
    setPhase('enrolling');
  });

  const confirm = useAction(async () => {
    const result = await confirmMfaEnrolment(code);
    if (!result.ok) return setError(result.error ?? 'That code was not accepted');
    setCodes(result.recoveryCodes ?? []);
    setEnabled(true);
    setCode('');
    setError(null);
    setPhase('codes');
  });

  const turnOff = useAction(async () => {
    const result = await disableMfa(password);
    if (!result.ok) return setError(result.error ?? 'Could not turn it off');
    setEnabled(false);
    setPassword('');
    setError(null);
    setPhase('idle');
  });

  const newCodes = useAction(async () => {
    const result = await regenerateRecoveryCodes(password);
    if (!result.ok) return setError(result.error ?? 'Could not issue new codes');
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
              Two-step authentication
            </Text>
            <Text as="p" variant="bodyMd" tone="subdued">
              A code from your phone as well as your password.
            </Text>
          </BlockStack>
          <Badge tone={enabled ? 'success' : 'neutral'}>{enabled ? 'On' : 'Off'}</Badge>
        </InlineStack>

        {error ? <Banner tone="critical">{error}</Banner> : null}

        {phase === 'codes' ? (
          <BlockStack gap="300">
            {/* Said BEFORE the list, not under it. */}
            <Banner tone="warning" title="Save these now">
              This is the only time these codes are shown. Each one works once, and they are
              how you get in if you lose your phone.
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
                I have saved them
              </Button>
            </InlineStack>
          </BlockStack>
        ) : null}

        {phase === 'enrolling' ? (
          <BlockStack gap="400">
            <Text as="p" variant="bodyMd">
              Add this key to your authenticator app, then enter the six-digit code it shows.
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
              label="Six-digit code"
              value={code}
              inputMode="numeric"
              autoComplete="one-time-code"
              onChange={setCode}
            />
            <InlineStack gap="200">
              <Button variant="primary" loading={confirm.pending} onClick={() => void confirm.run()}>
                Turn on
              </Button>
              <Button onClick={() => { setPhase('idle'); setError(null); }}>Cancel</Button>
            </InlineStack>
          </BlockStack>
        ) : null}

        {phase === 'disabling' || phase === 'regenerating' ? (
          <BlockStack gap="400">
            <Text as="p" variant="bodyMd">
              {phase === 'disabling'
                ? 'Enter your password to turn two-step off.'
                : 'Enter your password to issue new recovery codes. The old ones stop working.'}
            </Text>
            <TextField
              label="Current password"
              type="password"
              value={password}
              autoComplete="current-password"
              onChange={setPassword}
            />
            <InlineStack gap="200">
              {phase === 'disabling' ? (
                <Button tone="critical" loading={turnOff.pending} onClick={() => void turnOff.run()}>
                  Turn off
                </Button>
              ) : (
                <Button
                  variant="primary"
                  loading={newCodes.pending}
                  onClick={() => void newCodes.run()}
                >
                  Issue new codes
                </Button>
              )}
              <Button onClick={() => { setPhase('idle'); setError(null); setPassword(''); }}>
                Cancel
              </Button>
            </InlineStack>
          </BlockStack>
        ) : null}

        {phase === 'idle' ? (
          <InlineStack gap="200">
            {enabled ? (
              <>
                <Button tone="critical" onClick={() => setPhase('disabling')}>
                  Turn off
                </Button>
                <Button onClick={() => setPhase('regenerating')}>New recovery codes</Button>
              </>
            ) : (
              <Button variant="primary" loading={begin.pending} onClick={() => void begin.run()}>
                Turn on
              </Button>
            )}
          </InlineStack>
        ) : null}
      </BlockStack>
    </Card>
  );
}
