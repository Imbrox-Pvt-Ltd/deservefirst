/**
 * Web · app/verify-email/page.tsx
 * The destination of a confirmation email.
 *
 * REDEEMED ON THE SERVER, during this render, rather than by a button the
 * reader has to press. The link IS the consent — they already clicked it in
 * their mail client — and a second "confirm" step only exists to be abandoned.
 *
 * The consequence is that a mail client which pre-fetches links will burn the
 * token. That is acceptable here and would not be for a destructive action:
 * the worst case is somebody arriving at an already-verified address, which is
 * the outcome they wanted anyway.
 * Layer: web.
 */

import { AuthShell, BlockStack, Button, Link, Text } from '@deservefirst/ui';

import { verifyEmail } from '../actions/auth';
import { platformName } from '../../lib/brand';

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : '';

  const result = token
    ? await verifyEmail(token)
    : { ok: false, error: 'That link is incomplete. Open it from your email again.' };

  if (result.ok) {
    return (
      <AuthShell
        brandName={platformName}
        title="Email confirmed"
        subtitle="Thanks — we know we can reach you."
        pageNote="Need help? Contact your store owner or administrator."
      >
        <BlockStack gap="400">
          <Text as="p" variant="bodyMd" tone="subdued">
            Nothing else to do. You can close this tab.
          </Text>
          <Button variant="primary" size="large" fullWidth url="/lookup">
            Go to sign in
          </Button>
        </BlockStack>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      brandName={platformName}
      title="That link did not work"
      subtitle={result.error}
      pageNote="Need help? Contact your store owner or administrator."
    >
      <BlockStack gap="400">
        <Text as="p" variant="bodyMd" tone="subdued">
          Sign in and we will send another from your account settings.
        </Text>
        <Link url="/lookup">Go to sign in</Link>
      </BlockStack>
    </AuthShell>
  );
}
