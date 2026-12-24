'use client';

/**
 * Web · components/AppConsent.tsx
 * The screen where a merchant decides what an app may reach.
 *
 * This is the only place on the platform where somebody grants access to
 * software they did not write, so it is written to be read rather than clicked
 * through. Scopes appear as sentences about their own data — "Read customer
 * email addresses and phone numbers" — never as `read_customer_contact`, which
 * tells a merchant nothing while looking like it told them something.
 *
 * Sensitive scopes are called out separately and first. Burying the one line
 * that matters in a list of six is how consent screens become theatre.
 * Layer: web.
 */

import { useState, useTransition } from 'react';

import { Badge, Banner, BlockStack, Box, Button, Card, InlineStack, Page, Text, useTranslate } from '@deservefirst/ui';

import { approveInstall } from '../app/actions/consent';
import { permissionLabel, scopeWords } from '../lib/declared-words';
import type { AppConsentDto } from '../lib/types';
import { useRefusalFocus } from './use-refusal-focus';

export interface AppConsentProps {
  readonly handle: string;
  readonly consent: AppConsentDto;
  readonly canInstall: boolean;
}

export function AppConsent({ handle, consent, canInstall }: AppConsentProps) {
  const t = useTranslate();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const reason = useRefusalFocus(error, pending);

  // Asked again when they answer: nobody gives an app more than they hold.
  const notHeld = consent.rightsMissing;
  const sensitive = consent.scopes.filter((scope) => scope.restricted);
  const ordinary = consent.scopes.filter((scope) => !scope.restricted);

  const decide = (grant: boolean) =>
    startTransition(async () => {
      setError(null);
      const result = await approveInstall(handle, {
        grant,
        clientId: consent.clientId,
        redirectUri: consent.redirectUri,
        scopes: consent.scopes.map((scope) => scope.key),
        state: consent.state,
        codeChallenge: consent.codeChallenge,
        codeChallengeMethod: consent.codeChallengeMethod,
      });
      // On success the action redirects to the app's callback and never
      // returns; reaching here at all means it did not.
      if (!result.ok) setError(result.error ?? t('state.actionFailed'));
    });

  return (
    <Page
      title={consent.alreadyInstalled ? t('page.app.updateAccess') : t('page.app.install')}
      narrowWidth
    >
      <BlockStack gap="400">
        {error ? (
          <div ref={reason} tabIndex={-1} style={{ outline: 'none' }}>
            <Banner tone="critical" title={t('state.actionFailed')}>
              <Text as="p">{error}</Text>
            </Banner>
          </div>
        ) : null}

        <Card>
          <BlockStack gap="400">
            <BlockStack gap="100">
              <Text as="h2" variant="headingLg">
                {consent.appName}
              </Text>
              <Text as="p" tone="subdued">
                {consent.alreadyInstalled
                  ? t('consent.intro.installed')
                  : t('consent.intro.new')}
              </Text>
            </BlockStack>

            {sensitive.length > 0 ? (
              <Banner tone="warning" title={t('banner.consent.personalData')}>
                <BlockStack gap="100">
                  {sensitive.map((scope) => (
                    <Text as="p" key={scope.key}>
                      {scopeWords(t, scope).description}
                    </Text>
                  ))}
                </BlockStack>
              </Banner>
            ) : null}

            <BlockStack gap="200">
              <Text as="h3" variant="headingSm">
                {t('consent.reach')}
              </Text>
              {ordinary.length === 0 && sensitive.length === 0 ? (
                <Text as="p" tone="subdued">
                  {t('consent.reach.nothing')}
                </Text>
              ) : (
                <Box background="surfaceSecondary" padding="300" borderRadius="200">
                  <BlockStack gap="200">
                    {consent.scopes.map((scope) => (
                      <InlineStack key={scope.key} gap="200" blockAlign="start" wrap={false}>
                        <Badge tone={scope.access === 'write' ? 'attention' : undefined}>
                          {t(scope.access === 'write' ? 'consent.access.write' : 'consent.access.read')}
                        </Badge>
                        <BlockStack gap="50">
                          <Text as="span" fontWeight="medium">
                            {scopeWords(t, scope).label}
                          </Text>
                          <Text as="span" tone="subdued" variant="bodySm">
                            {scopeWords(t, scope).description}
                          </Text>
                        </BlockStack>
                      </InlineStack>
                    ))}
                  </BlockStack>
                </Box>
              )}
            </BlockStack>

            <Text as="p" tone="subdued" variant="bodySm">
              {t('consent.removable')}
            </Text>

            {canInstall && notHeld.length > 0 ? (
              <Banner tone="warning" title={t('banner.consent.rightsMissing')}>
                <BlockStack gap="100">
                  <Text as="p">{t('banner.consent.rightsMissing.body')}</Text>
                  <ul>
                    {notHeld.map((key) => (
                      <li key={key}>{permissionLabel(t, { key, label: key })}</li>
                    ))}
                  </ul>
                </BlockStack>
              </Banner>
            ) : null}

            {canInstall ? (
              <InlineStack gap="200">
                {notHeld.length === 0 ? (
                  <Button variant="primary" disabled={pending} onClick={() => decide(true)}>
                    {consent.alreadyInstalled ? t('page.app.updateAccess') : t('page.app.install')}
                  </Button>
                ) : null}
                <Button disabled={pending} onClick={() => decide(false)}>
                  {t('consent.cancel')}
                </Button>
              </InlineStack>
            ) : (
              // Not a disabled button: the person needs to know WHY, and that
              // the answer is somebody else rather than a broken page.
              <Banner tone="info" title={t('banner.consent.blocked')}>
                <Text as="p">{t('consent.blocked.body')}</Text>
              </Banner>
            )}
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
