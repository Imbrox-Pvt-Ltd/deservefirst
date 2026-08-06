'use client';

/**
 * Web · components/SignInAlternatives.tsx
 * Every sign-in method except the password form, rendered from what the server
 * says this install offers.
 *
 * NOTHING HERE IS HARD-CODED. The list, the labels, the order and whether each
 * one works all come from the API's sign-in method registry, so adding a real
 * provider later is a registration on the server and zero lines in this file.
 * That is the point: the reference shows four providers on its login and two on
 * its signup, and a screen that spells them out cannot express that.
 *
 * Methods that are registered but not built render as UNAVAILABLE rather than
 * being dropped. A live-looking button that does nothing reads as a broken site;
 * an absent one makes the screen quietly disagree with the reference. Worth
 * knowing what the design system does with `disabled`: it sets `aria-disabled`
 * and `tabindex="-1"`, NOT the `disabled` attribute, deliberately, so a screen
 * reader can still reach the control. A mouse click therefore still fires an
 * event — inert here only because an unavailable method gets no handler.
 *
 * Providers are named in text rather than drawn as their logos. We have no
 * licence to those marks and no assets for them.
 * Layer: web.
 */

import { BlockStack, Box, Button, InlineStack, Text } from '@deservefirst/ui';

import type { SignInMethod } from '../lib/sign-in-methods';

export function SignInAlternatives({ methods }: { methods: readonly SignInMethod[] }) {
  // The password form is rendered by the screen itself, above this.
  const alternatives = methods.filter((method) => method.id !== 'password');
  if (alternatives.length === 0) return null;

  /**
   * Full-width on its own row, or share a row as tiles. The reference does the
   * same: passkey gets a row, the federated providers sit side by side. Keyed
   * off `kind` rather than a hand-written list so a new provider lands in the
   * right shape without being named here.
   */
  const stacked = alternatives.filter((method) => method.kind !== 'federated');
  const tiled = alternatives.filter((method) => method.kind === 'federated');
  const anyUnavailable = alternatives.some((method) => !method.available);

  return (
    <BlockStack gap="400">
      {/**
       * A rule with a word set into it. Two lines rather than one span with a
       * background colour, so it survives both colour schemes without needing
       * to know which one it is on.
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

      {stacked.map((method) => (
        <Button key={method.id} size="large" fullWidth disabled={!method.available}>
          {method.label}
        </Button>
      ))}

      {tiled.length > 0 ? (
        <InlineStack gap="200" wrap={false}>
          {tiled.map((method) => (
            <div key={method.id} style={{ flex: 1, minWidth: 0 }}>
              <Button fullWidth disabled={!method.available}>
                {method.label}
              </Button>
            </div>
          ))}
        </InlineStack>
      ) : null}

      {/**
       * One caption for the whole group. Repeating "coming soon" on six
       * controls says it six times and explains it none. Absent entirely once
       * every method works, rather than becoming a line that is no longer true.
       */}
      {anyUnavailable ? (
        <Box>
          <Text as="p" variant="bodySm" tone="subdued" alignment="center">
            These are coming soon. Use your email and password for now.
          </Text>
        </Box>
      ) : null}
    </BlockStack>
  );
}
