'use client';

/**
 * Web · components/DevMailbox.tsx
 * Reading mail that was never sent.
 *
 * The LINK is the point. Everything else on a captured message is context —
 * what somebody actually wants is to click the thing the email would have
 * asked them to click, which is why links are lifted out and made the primary
 * action rather than left inside the body text.
 * Layer: web.
 */

import { useEffect, useState } from 'react';

import { Badge, Banner, BlockStack, Box, Button, Card, InlineStack, Page, Text, useTranslate } from '@deservefirst/ui';

import type { CapturedMail } from '../app/dev/mail/page';

/** What the message was for, said in words rather than as a slug. */
const KIND_LABEL: Record<string, string> = {
  'email-verification': 'Confirm email',
  'password-reset': 'Password reset',
};

function when(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function DevMailbox({ source }: { source: string }) {
  const t = useTranslate();
  // Undefined while asking; null distinguishes "not available" from "nothing sent yet".
  const [messages, setMessages] = useState<readonly CapturedMail[] | null>();

  useEffect(() => {
    fetch(source, { cache: 'no-store' })
      .then(async (response) => (response.ok ? ((await response.json())?.data?.messages ?? []) : null))
      .catch(() => null)
      .then(setMessages);
  }, [source]);

  if (messages === undefined) return null;

  if (messages === null) {
    return (
      <Page title={t('page.developerMailbox')} narrowWidth>
        <Banner tone="critical" title={t('banner.mailbox.unavailable')}>
          <Text as="p" variant="bodyMd">
            This exists only on the machine the API runs on, with NODE_ENV=development and email
            captured rather than sent. Start the API with `pnpm dev`, and open this page there.
          </Text>
        </Banner>
      </Page>
    );
  }

  return (
    <Page
      title={t('page.developerMailbox')}
      subtitle={t('page.developerMailbox.sub')}
      narrowWidth
    >
      <BlockStack gap="400">
        {messages.length === 0 ? (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                Nothing captured yet
              </Text>
              <Text as="p" variant="bodyMd" tone="subdued">
                Sign up, or ask for a password reset, and it will appear here.
              </Text>
            </BlockStack>
          </Card>
        ) : null}

        {messages.map((message) => (
          <Card key={message.id}>
            <BlockStack gap="300">
              <InlineStack align="space-between" blockAlign="start" gap="300">
                <BlockStack gap="100">
                  <InlineStack gap="200">
                    <Text as="h2" variant="headingSm">
                      {message.subject}
                    </Text>
                    {message.metadata?.kind ? (
                      <Badge tone="info">
                        {KIND_LABEL[message.metadata.kind] ?? message.metadata.kind}
                      </Badge>
                    ) : null}
                    {message.status === 'failed' ? <Badge tone="critical">Failed</Badge> : null}
                  </InlineStack>
                  <Text as="p" variant="bodySm" tone="subdued" breakWord>
                    To {message.to.join(', ')} · {when(message.createdAt)}
                  </Text>
                </BlockStack>
              </InlineStack>

              {message.links.length > 0 ? (
                <InlineStack gap="200">
                  {message.links.map((link) => (
                    /* A real link, so it can be middle-clicked into a new tab —
                       which is what somebody testing two accounts wants. */
                    <Button key={link} size="slim" variant="primary" url={link}>
                      Open link
                    </Button>
                  ))}
                </InlineStack>
              ) : null}

              <Box background="surfaceSecondary" padding="300" borderRadius="200">
                <Text as="p" variant="bodySm" breakWord>
                  {message.text}
                </Text>
              </Box>
            </BlockStack>
          </Card>
        ))}
      </BlockStack>
    </Page>
  );
}
