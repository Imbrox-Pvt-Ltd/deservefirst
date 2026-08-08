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
 * A method that is registered but not built IS NOT RENDERED AS A CONTROL
 * (gap B01-004). It used to draw a disabled Button, which still looks like a
 * button and still receives a click — the design system sets `aria-disabled`
 * and `tabindex="-1"` rather than the `disabled` attribute, so the element is
 * reachable and clickable and simply has no handler. That is the definition of
 * a dead control, and the standards reject it outright (R5).
 *
 * They are named in one sentence instead. The registry still decides what
 * exists, so the day a provider is built it appears as a real button here with
 * no edit to this file — which is the behaviour the sentence would otherwise
 * have to be deleted to reach.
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
  const usable = alternatives.filter((method) => method.available);
  const stacked = usable.filter((method) => method.kind !== 'federated');
  const tiled = usable.filter((method) => method.kind === 'federated');
  const pending = alternatives.filter((method) => !method.available);

  // Nothing to show at all: no rule, no caption, no empty space where a choice
  // used to be.
  if (usable.length === 0 && pending.length === 0) return null;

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
        <Button key={method.id} size="large" fullWidth>
          {method.label}
        </Button>
      ))}

      {tiled.length > 0 ? (
        <InlineStack gap="200" wrap={false}>
          {tiled.map((method) => (
            <div key={method.id} style={{ flex: 1, minWidth: 0 }}>
              <Button fullWidth>{method.label}</Button>
            </div>
          ))}
        </InlineStack>
      ) : null}

      {/**
       * The ones that do not exist yet, as a sentence rather than as controls.
       *
       * Named, so the screen still says what is coming, and one line rather
       * than six — repeating "coming soon" on six buttons says it six times and
       * explains it none. The whole paragraph disappears once every registered
       * method works, rather than becoming a line that is no longer true.
       */}
      {pending.length > 0 ? (
        <Box>
          <Text as="p" variant="bodySm" tone="subdued" alignment="center">
            {pending.map((method) => method.label).join(', ')} are coming soon. Use your email and
            password for now.
          </Text>
        </Box>
      ) : null}
    </BlockStack>
  );
}
