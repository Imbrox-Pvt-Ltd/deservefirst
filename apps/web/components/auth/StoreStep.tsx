'use client';

/**
 * Web · components/auth/StoreStep.tsx
 * Which store you are signing in TO.
 *
 * A separate question from who you are, and only asked when there is more than
 * nothing to choose. Each row carries its OWN loading state — pressing one
 * store should show that store opening, not grey out the list, because the
 * whole point of the screen is that they are alternatives.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { AuthShell, Banner, BlockStack, Button, Text, themeMeta, useAction } from '@deservefirst/ui';

import { chooseStore } from '../../app/actions/auth';

const BRAND = themeMeta.platformName;
const NEED_HELP = 'Need help? Contact your store owner or administrator.';

export interface StoreChoice {
  readonly id: string;
  readonly handle: string;
  readonly name: string;
}

function StoreButton({
  store,
  onFailed,
}: {
  store: StoreChoice;
  onFailed: (message: string) => void;
}) {
  const router = useRouter();

  /**
   * One `useAction` per row, so `pending` is that row's own. A single flag
   * shared by the list would spin every button when one was pressed.
   */
  const { pending, run } = useAction(async () => {
    const result = await chooseStore(store.id);
    if (!result.ok) {
      onFailed(result.error ?? 'Could not open that store');
      return;
    }
    router.push(`/store/${store.handle}`);
    router.refresh();
  });

  return (
    <Button size="large" fullWidth textAlign="left" loading={pending} onClick={() => void run()}>
      {store.name}
    </Button>
  );
}

export function StoreStep({ stores }: { stores: readonly StoreChoice[] }) {
  const [error, setError] = useState<string | null>(null);

  return (
    <AuthShell
      brandName={BRAND}
      title="Choose a store"
      subtitle="Everything after this is scoped to the one you pick. You can switch without signing in again."
      pageNote={NEED_HELP}
    >
      <BlockStack gap="200">
        {error ? <Banner tone="critical">{error}</Banner> : null}

        {stores.length === 0 ? (
          <Text as="p" tone="subdued">
            This account does not have a store yet.
          </Text>
        ) : null}

        {stores.map((store) => (
          <StoreButton key={store.id} store={store} onFailed={setError} />
        ))}
      </BlockStack>
    </AuthShell>
  );
}
