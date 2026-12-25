'use client';

/**
 * Web · components/security/OrganizationRefused.tsx
 * What stands in place of a store whose organization has a rule this person
 * does not meet, with the way to meet it.
 * Layer: web.
 */

import { BlockStack, Box, Button, Card, InlineStack, Text, useAction, useTranslate } from '@deservefirst/ui';

import { signOut } from '../../app/actions/auth';
import { signInUrl } from '../../lib/auth-entry';
import type { RefusedStore } from '../../lib/stores';

const WORDS: Readonly<Record<string, string>> = {
  'access.denied.secureSignIn': 'orgSecurity.refused.setUp',
  'access.denied.secureSignInAgain': 'orgSecurity.refused.again',
  'access.denied.networkAddress': 'orgSecurity.refused.address',
};

export function OrganizationRefused({ name, refused, hasOthers }: {
  readonly name: string;
  readonly refused: RefusedStore;
  readonly hasOthers: boolean;
}) {
  const t = useTranslate();
  const { reason, params } = refused;
  // Out and in again, back to this page: this time a code is asked for.
  const again = useAction(async () => {
    await signOut().catch(() => undefined);
    window.location.assign(signInUrl(window.location.pathname));
  });
  return (
    <Box padding="400">
      <Box maxWidth="480px" width="100%">
        <Card padding="1000">
          <BlockStack gap="500">
            <Text as="h1" variant="headingXl">{t('orgSecurity.refused.title', { name })}</Text>
            <Text as="p">{t(WORDS[reason] ?? reason, params)}</Text>
            <InlineStack gap="200">
              {reason === 'access.denied.secureSignIn' ? (
                <Button variant="primary" url="/account/security">{t('orgSecurity.setUp')}</Button>
              ) : null}
              {reason === 'access.denied.secureSignInAgain' ? (
                <Button variant="primary" loading={again.pending} onClick={() => void again.run()}>
                  {t('orgSecurity.signInAgain')}
                </Button>
              ) : null}
              {hasOthers ? <Button url="/">{t('store.suspended.others')}</Button> : null}
            </InlineStack>
          </BlockStack>
        </Card>
      </Box>
    </Box>
  );
}
