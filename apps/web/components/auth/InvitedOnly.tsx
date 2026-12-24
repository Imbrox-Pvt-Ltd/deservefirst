'use client';

/**
 * Web · components/auth/InvitedOnly.tsx
 * The sign-up page while accounts are by invitation.
 *
 * No form: every address would get the same refusal. It says what to do
 * instead, for somebody who was invited and for somebody who has an account.
 * Layer: web.
 */

import { AuthShell, BlockStack, Button, Text, themeMeta, useTranslate } from '@deservefirst/ui';

export function InvitedOnly() {
  const t = useTranslate();
  return (
    <AuthShell
      brandName={themeMeta.platformName}
      title={t('auth.invitedOnly.title')}
      pageNote={t('auth.invitedOnly.who', { brand: themeMeta.platformName })}
    >
      <BlockStack gap="400">
        <Text as="p">{t('auth.invitedOnly.body')}</Text>
        <Button url="/lookup" variant="primary" size="large" fullWidth>
          {t('auth.login')}
        </Button>
      </BlockStack>
    </AuthShell>
  );
}
