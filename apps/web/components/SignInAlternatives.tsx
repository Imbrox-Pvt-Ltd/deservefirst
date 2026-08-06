'use client';

/**
 * Web · components/SignInAlternatives.tsx
 * The sign-in methods the reference offers that we have not built yet.
 *
 * Shown rather than omitted, because the shape of the screen is part of what is
 * being matched — but shown as UNAVAILABLE rather than as working controls. A
 * button that looks live and does nothing is worse than no button: somebody
 * presses it, nothing happens, and the conclusion is that the site is broken
 * rather than that the feature is not here yet.
 *
 * Each is disabled at the control rather than merely styled grey, so it is
 * announced as unavailable and skipped by the keyboard. Worth knowing what the
 * design system actually does with `disabled`: it sets `aria-disabled` and
 * `tabindex="-1"`, NOT the `disabled` attribute — deliberately, so a screen
 * reader can still reach and describe the control. A mouse click therefore
 * still fires an event, which is inert here only because none of these have a
 * handler. If one ever gets one, it needs its own guard.
 *
 * The federated providers are named in text rather than drawn as their logos.
 * We have no licence to their marks and no assets for them, and a row of
 * wordmarks we are not entitled to use is not a thing to ship for the sake of
 * a placeholder.
 * Layer: web.
 */

import { BlockStack, Box, Button, InlineStack, Text } from '@deservefirst/ui';

/** Named for what a person would recognise, not for the protocol underneath. */
const FEDERATED = ['Google', 'Apple', 'Facebook', 'WhatsApp'] as const;

export function SignInAlternatives() {
  return (
    <BlockStack gap="400">
      {/**
       * A rule with a word set into it. Two lines rather than one with a
       * background-coloured span, so it survives both colour schemes without
       * needing to know which one it is on.
       */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--p-space-300)',
          color: 'var(--p-color-text-secondary)',
          fontSize: 'var(--p-font-size-325)',
        }}
      >
        <span style={{ flex: 1, height: 1, background: 'var(--p-color-border)' }} />
        or
        <span style={{ flex: 1, height: 1, background: 'var(--p-color-border)' }} />
      </div>

      <Button size="large" fullWidth disabled>
        Sign in with passkey
      </Button>

      <InlineStack gap="200" wrap={false}>
        {FEDERATED.map((provider) => (
          <div key={provider} style={{ flex: 1, minWidth: 0 }}>
            <Button fullWidth disabled>
              {provider}
            </Button>
          </div>
        ))}
      </InlineStack>

      {/**
       * One caption for the whole group. Repeating "coming soon" on six
       * controls says it six times and explains it none.
       */}
      <Box>
        <Text as="p" variant="bodySm" tone="subdued" alignment="center">
          Passkeys and social sign-in are coming soon. Use your email and password for now.
        </Text>
      </Box>
    </BlockStack>
  );
}
