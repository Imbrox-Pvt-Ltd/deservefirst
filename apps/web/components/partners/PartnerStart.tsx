'use client';

/**
 * Web · components/partners/PartnerStart.tsx
 * "How would you like to get started as a partner?"
 *
 * Two ways in, and the second is not decoration: most people joining a partner
 * organisation are being added to one that exists, and a screen offering only
 * "create" makes them create a duplicate of their own employer.
 * Layer: web.
 */

import { AuthShell, BlockStack, Button, InlineStack, Link, Text, themeMeta, useTranslate } from '@deservefirst/ui';

const BRAND = themeMeta.platformName;

export function PartnerStart() {
  const t = useTranslate();

  return (
    <AuthShell
      brandName={BRAND}
      title={t('auth.partnerStart')}
      pageNote={
        <>
          Signed in already. <Link url="/logout">Log out</Link>
        </>
      }
    >
      <BlockStack gap="300">
        <Button size="large" fullWidth textAlign="left" url="/partners/signup/create-organization">
          Create and set up a new partner organization
        </Button>

        {/**
         * Present and honestly unavailable. Joining needs an invitation, which
         * needs the invitation flow — showing it as ready would send somebody
         * looking for a screen that does not exist.
         */}
        <Button size="large" fullWidth textAlign="left" disabled>
          Join an existing partner organization
        </Button>

        <InlineStack align="start">
          <Text as="span" variant="bodySm" tone="subdued">
            Joining is by invitation — ask an admin of that organization to send you one.
          </Text>
        </InlineStack>
      </BlockStack>
    </AuthShell>
  );
}
