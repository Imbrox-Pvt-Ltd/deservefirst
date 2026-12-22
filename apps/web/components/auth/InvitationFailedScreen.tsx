'use client';

/**
 * Web · components/auth/InvitationFailedScreen.tsx
 * What an invitation link says when its token will not preview.
 *
 * **B82-028 / B82-014.** The success path already had a client component —
 * `AcceptInvitation` — and the failure path, three lines below it in the same
 * server route, had none, so its `pageNote`, its body and its link stayed
 * English. That asymmetry is worth naming: a screen gets migrated when somebody
 * works on it, and nobody works on the branch that only renders for a link that
 * broke.
 * Layer: web.
 */

import { AuthShell, BlockStack, Link, Text, useTranslate } from '@deservefirst/ui';

export function InvitationFailedScreen({
  brandName,
  reason,
}: {
  readonly brandName: string;
  /** A catalogue key from the route, or the API's own refusal detail. */
  readonly reason?: string;
}) {
  const t = useTranslate();

  return (
    <AuthShell
      brandName={brandName}
      title="auth.invitationFailed"
      subtitle={reason}
      pageNote={t('auth.needHelp.inviter')}
    >
      <BlockStack gap="400">
        <Text as="p" variant="bodyMd" tone="subdued">
          {t('auth.invitation.oneUse')}
        </Text>
        <Link url="/lookup">{t('auth.goToSignIn')}</Link>
      </BlockStack>
    </AuthShell>
  );
}
