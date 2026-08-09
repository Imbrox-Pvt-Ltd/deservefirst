/**
 * Web · app/invitation/page.tsx
 * The destination of an invitation email.
 *
 * This page is the difference between an invitation and a half-invite. The API
 * could accept a token from the first day the endpoint existed; a colleague
 * clicking the link in their mail client got a 404, which is precisely the
 * "looks shipped, does nothing" failure R5 is about — and it is invisible from
 * the admin, because the person who sees it is not the person who sent it.
 *
 * Redeemed during this render rather than behind a button, for the same reason
 * `verify-email` is: the click in the mail client IS the consent, and a second
 * confirm step exists only to be abandoned. The cost is that a link-prefetching
 * mail client burns the token — acceptable here, because the worst outcome is
 * arriving already accepted, which is what they wanted.
 * Layer: web.
 */

import { AuthShell, BlockStack, Button, Link, Text } from '@deservefirst/ui';

import { acceptInvitation } from '../actions/auth';
import { platformName } from '../../lib/brand';

export default async function InvitationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : '';

  const result = token
    ? await acceptInvitation(token)
    : { ok: false, error: 'That link is incomplete. Open it from your email again.' };

  if (result.ok) {
    return (
      <AuthShell
        brandName={platformName}
        title="You’re in"
        subtitle={
          result.organizationName
            ? `You now have a seat in ${result.organizationName}.`
            : 'Your invitation has been accepted.'
        }
        pageNote="Need help? Contact whoever invited you."
      >
        <BlockStack gap="400">
          <Text as="p" variant="bodyMd" tone="subdued">
            {/*
              * Said plainly because it is the next thing they will hit. An
              * invited account has no password yet — sending them to a sign-in
              * form without this reads as the invitation not having worked.
              */}
            Sign in with this email address. If you have never set a password, use “Forgot
            password” once to choose one.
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
      title="That invitation did not work"
      subtitle={result.error}
      pageNote="Need help? Contact whoever invited you."
    >
      <BlockStack gap="400">
        <Text as="p" variant="bodyMd" tone="subdued">
          Invitations expire, can be used only once, and can be withdrawn. Ask for a new one.
        </Text>
        <Link url="/lookup">Go to sign in</Link>
      </BlockStack>
    </AuthShell>
  );
}
