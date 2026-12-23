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
 * **B82-036.** That paragraph was true of the UNAVAILABLE half and false of the
 * other: an `available` method was drawn as a `<Button>` with no `onClick`, no
 * `url` and no `submit` — the same dead control the paragraph above refuses,
 * one branch over. It was invisible because nothing is available yet, so the
 * branch has never rendered; it would have shipped on the first real provider,
 * which is the worst possible day to find it.
 *
 * The answer was already written above rather than needing to be invented: a
 * method that cannot be pressed is not drawn as a control. So `startable` is
 * what decides the buttons now — available AND somewhere to go — and a method
 * that claims to be available with no start URL joins the sentence instead of
 * becoming a button that does nothing. A sentence that undersells a working
 * provider is a bug somebody reports; a button that does nothing is a bug
 * somebody blames themselves for.
 *
 * Providers are named in text rather than drawn as their logos. We have no
 * licence to those marks and no assets for them.
 * Layer: web.
 */

import { BlockStack, Box, Button, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import type { SignInMethod } from '../lib/sign-in-methods';

export function SignInAlternatives({ methods }: { methods: readonly SignInMethod[] }) {
  const t = useTranslate();

  // The password form is rendered by the screen itself, above this.
  const alternatives = methods.filter((method) => method.id !== 'password');
  if (alternatives.length === 0) return null;

  /**
   * Full-width on its own row, or share a row as tiles. The reference does the
   * same: passkey gets a row, the federated providers sit side by side. Keyed
   * off `kind` rather than a hand-written list so a new provider lands in the
   * right shape without being named here.
   */
  const canStart = (method: SignInMethod): method is SignInMethod & { startUrl: string } =>
    method.available && typeof method.startUrl === 'string' && method.startUrl !== '';

  /** The server's own words, or a company's name, which is never translated. */
  const named = (method: SignInMethod) => (method.kind === 'passkey' ? t('signIn.passkey') : method.label);

  const startable = alternatives.filter(canStart);
  const stacked = startable.filter((method) => method.kind !== 'federated');
  const tiled = startable.filter((method) => method.kind === 'federated');
  const pending = alternatives.filter((method) => !canStart(method));

  // Nothing to show at all: no rule, no caption, no empty space where a choice
  // used to be.
  if (startable.length === 0 && pending.length === 0) return null;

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
        {t('signIn.or')}
        <span style={{ flex: 1, height: 1, background: 'var(--p-color-border)' }} />
      </div>

      {/**
       * `url`, which is what makes these real controls.
       *
       * A destination belongs to a link, and the kit renders an anchor for it —
       * so middle-click opens a tab, the context menu offers the address, and a
       * screen reader announces a link. Deliberately not `external`: an OAuth
       * start is the first leg of a round trip back to this admin, and a new tab
       * would strand the visitor's return in a window they did not open.
       */}
      {stacked.map((method) => (
        <Button key={method.id} size="large" fullWidth url={method.startUrl}>
          {named(method)}
        </Button>
      ))}

      {tiled.length > 0 ? (
        <InlineStack gap="200" wrap={false}>
          {tiled.map((method) => (
            <div key={method.id} style={{ flex: 1, minWidth: 0 }}>
              <Button fullWidth url={method.startUrl}>
                {named(method)}
              </Button>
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
       *
       * One key for one method and another for several, because the verb agrees
       * with the count in both languages — « Google arrive » against « Google et
       * Apple arrivent », and `are coming soon` was already wrong for a list of
       * one. `{methods}` carries provider NAMES, which are each company's own
       * mark and are never translated, so this is not the **B58-005** shape:
       * nothing platform-written travels through the hole.
       */}
      {pending.length > 0 ? (
        <Box>
          <Text as="p" variant="bodySm" tone="subdued" alignment="center">
            {t(pending.length === 1 ? 'signIn.pending.one' : 'signIn.pending.many', {
              methods: pending.map(named).join(', '),
            })}
          </Text>
        </Box>
      ) : null}
    </BlockStack>
  );
}
