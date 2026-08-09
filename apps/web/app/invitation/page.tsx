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
 * It PREVIEWS rather than accepts. Batch 17 redeemed the token during this
 * render, mirroring email confirmation, and that stopped being right the moment
 * accepting could also set a password: consuming a token to draw a form means
 * anybody who closes the tab — or whose mail client prefetches links — returns
 * to "already used" holding an account they cannot sign into. Nothing is spent
 * until the form is submitted.
 * Layer: web.
 */

import { AuthShell, BlockStack, Link, Text } from '@deservefirst/ui';

import { AcceptInvitation } from '../../components/AcceptInvitation';
import { previewInvitation } from '../actions/auth';
import { platformName } from '../../lib/brand';

export default async function InvitationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : '';

  const preview = token
    ? await previewInvitation(token)
    : { ok: false as const, error: 'That link is incomplete. Open it from your email again.' };

  if (preview.ok) {
    return (
      <AcceptInvitation
        token={token}
        organizationName={preview.organizationName ?? 'your organization'}
        email={preview.email ?? null}
        needsPassword={preview.needsPassword ?? false}
        brandName={platformName}
      />
    );
  }

  return (
    <AuthShell
      brandName={platformName}
      title="That invitation did not work"
      subtitle={preview.error}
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
