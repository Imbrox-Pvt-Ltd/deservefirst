'use client';

/**
 * Web · components/auth/VerifyEmailScreen.tsx
 * What a confirmation link says once the route has redeemed it.
 *
 * **B82-028 / B82-014.** `/verify-email` is a SERVER page — it redeems the
 * token during the render, so it cannot be a client component and cannot call
 * `useTranslate`. Its `pageNote`, its body and its one link were therefore
 * English in every locale, and `pageNote` in particular was in no rule's
 * attribute set.
 *
 * The split is the one `/account/security` uses and `ErrorState` has used since
 * **B38-002**: the route keeps the token work and hands down a RESULT; this
 * component owns every word on the screen. Nothing in the design system had to
 * change for it, which is the point — `AuthShell` already resolves its own
 * `title` and `subtitle`, and the remaining English was all on this side of the
 * boundary.
 * Layer: web.
 */

import { AuthShell, BlockStack, Button, Link, Text, useTranslate } from '@deservefirst/ui';

export function VerifyEmailScreen({
  brandName,
  confirmed,
  reason,
}: {
  readonly brandName: string;
  readonly confirmed: boolean;
  /**
   * Why it did not work: a catalogue key when the ROUTE knows the reason, and
   * the API's own `detail` when it came off the wire.
   *
   * `AuthShell` runs `t()` over a string subtitle and returns what it does not
   * recognise, so both travel through the same prop. Translating the API's
   * refusal details is a separate gap and is not claimed here — what this pack
   * fixes is the one sentence the route itself wrote, which is now
   * `auth.linkIncomplete.sub`, a key that already existed in both catalogues.
   */
  readonly reason?: string;
}) {
  const t = useTranslate();

  if (confirmed) {
    return (
      <AuthShell
        brandName={brandName}
        title="auth.emailConfirmed"
        subtitle="auth.emailConfirmed.sub"
        pageNote={t('auth.needHelp.store')}
      >
        <BlockStack gap="400">
          <Text as="p" variant="bodyMd" tone="subdued">
            {t('auth.emailConfirmed.done')}
          </Text>
          <Button variant="primary" size="large" fullWidth url="/lookup">
            {t('auth.goToSignIn')}
          </Button>
        </BlockStack>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      brandName={brandName}
      title="auth.linkFailed"
      subtitle={reason}
      pageNote={t('auth.needHelp.store')}
    >
      <BlockStack gap="400">
        <Text as="p" variant="bodyMd" tone="subdued">
          {t('auth.emailConfirmed.resend')}
        </Text>
        <Link url="/lookup">{t('auth.goToSignIn')}</Link>
      </BlockStack>
    </AuthShell>
  );
}
