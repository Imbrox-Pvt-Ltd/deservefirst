'use client';

/**
 * Web · components/stores/CreateStore.tsx
 * Opening a store.
 *
 * Everything here is OPTIONAL. The reference lets this whole screen be skipped,
 * and it is right to: the answers tailor onboarding, and a required field
 * between somebody and the product they just signed up for is a field that
 * loses them. "I'll do this later" creates the store with defaults.
 *
 * The address is generated rather than asked for — see lib/store-handle.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { AuthShell, Banner, BlockStack, Button, InlineStack, Link, Text, TextField, themeMeta, useAction, useTranslate } from '@deservefirst/ui';

import { createStore } from '../../app/actions/stores';
import { generateStoreHandle } from '../../lib/store-handle';

const BRAND = themeMeta.platformName;

/** What they plan to do. Several can be true at once. */
const INTENTS = [
  { id: 'online', label: 'Sell online' },
  { id: 'in-person', label: 'Sell in person' },
  { id: 'dropshipping', label: 'Dropshipping' },
  { id: 'digital', label: 'Sell digital products' },
  { id: 'migrate', label: 'Move an existing store' },
] as const;

export function CreateStore() {
  const router = useRouter();
  const [chosen, setChosen] = useState<readonly string[]>(['online']);
  const t = useTranslate();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const storeName = name.trim() || 'My Store';
    const result = await createStore({
      name: storeName,
      handle: generateStoreHandle(storeName),
    });

    if (!result.ok) {
      setError(result.error ?? t('state.actionFailed'));
      return;
    }
    // Through /enter, so the session is scoped on the way in.
    router.push(`/enter/${result.handle}`);
    router.refresh();
  };

  const { pending, run } = useAction(submit);
  const { pending: skipping, run: skip } = useAction(submit);

  const toggle = (id: string) =>
    setChosen((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );

  return (
    <AuthShell
      brandName={BRAND}
      title="What can we help you do?"
      subtitle="Pick anything that applies. We will tailor the setup — none of it is binding."
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          void run();
        }}
      >
        <BlockStack gap="500">
          {error ? <Banner tone="critical">{error}</Banner> : null}

          {/**
           * Toggles, not radio buttons: "sell online AND in person" is the
           * ordinary case for a shop with a counter, and forcing one would make
           * the answer wrong for most of them.
           */}
          <InlineStack gap="200">
            {INTENTS.map((intent) => (
              <Button
                key={intent.id}
                size="slim"
                pressed={chosen.includes(intent.id)}
                onClick={() => toggle(intent.id)}
              >
                {intent.label}
              </Button>
            ))}
          </InlineStack>

          <TextField
            label="What should we call your store?"
            value={name}
            onChange={setName}
            placeholder="My Store"
            helpText="You can change this at any time. We will pick a web address for you."
          />

          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            Continue
          </Button>

          <div style={{ textAlign: 'center' }}>
            {/* Creates the store with defaults. Skipping is not abandoning. */}
            <Link onClick={() => void skip()}>
              {skipping ? 'Creating…' : "I'll do this later"}
            </Link>
          </div>

          <Text as="p" variant="bodySm" tone="subdued" alignment="center">
            Nothing is public until you publish it.
          </Text>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
