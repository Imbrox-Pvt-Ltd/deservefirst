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
 *
 * **B82-028.** Both branches are client components now. The accepting one
 * always was; the refusing one was drawn here, in a page that cannot reach the
 * catalogue, which is why its note and its body stayed English.
 * Layer: web.
 */

import { AcceptInvitation } from '../../components/AcceptInvitation';
import { AuthNoAnswer } from '../../components/auth/AuthNoAnswer';
import { InvitationFailedScreen } from '../../components/auth/InvitationFailedScreen';
import { invitationOffer } from '../actions/auth';
import type { HeldThings } from '../actions/confirm-address';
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
    : { ok: false as const, error: 'auth.linkIncomplete.sub', retry: false };

  if (preview.ok) {
    const offer = await invitationOffer(token);
    const { startsAfresh, holds } = preview as {
      readonly startsAfresh?: boolean;
      readonly holds?: HeldThings | null;
    };
    return (
      <AcceptInvitation
        token={token}
        /**
         * The organisation's own name, or a KEY when the preview had none.
         *
         * It is interpolated into « Rejoindre {name} », and a `{param}` must
         * not carry platform-written English (**B58-005**) — `your
         * organization` was doing exactly that inside a French sentence.
         * `AcceptInvitation` resolves it before interpolating, so a real name
         * passes through untouched (**B67-003**).
         */
        organizationName={preview.organizationName ?? 'invitation.organization.unnamed'}
        email={preview.email ?? null}
        offer={offer}
        needsPassword={preview.needsPassword ?? false}
        startsAfresh={startsAfresh}
        holds={holds}
        brandName={platformName}
      />
    );
  }

  if (preview.retry) return <AuthNoAnswer title="auth.invitation" refusal={preview} />;

  return <InvitationFailedScreen brandName={platformName} reason={preview.error} />;
}
