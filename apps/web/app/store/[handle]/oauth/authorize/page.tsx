/**
 * Web · app/store/[handle]/oauth/authorize/page.tsx
 * Where an app sends a merchant to be asked.
 *
 * Under /store/{handle} on purpose: an install is scoped to one store, and
 * putting the store in the path means the question "which store am I granting
 * access to" is answered by the URL rather than by whatever the session
 * happened to be pointing at when the link was opened.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { adminScreen } from '../../../../../lib/admin-screen';
import { signInUrl } from '../../../../../lib/auth-entry';

import { apiFetch, refusal } from '../../../../../lib/api';
import { SessionUnreadable } from '../../../../../components/SessionUnreadable';
import { readSession } from '../../../../../lib/stores';
import { AppConsent } from '../../../../../components/AppConsent';
import { ErrorState } from '../../../../../components/ErrorState';
import type { AppConsentDto } from '../../../../../lib/types';

export default adminScreen('/store/:handle/oauth/authorize', async function AuthorizePage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const search = await searchParams;
  const one = (key: string) => {
    const value = search[key];
    return typeof value === 'string' ? value : Array.isArray(value) ? (value[0] ?? null) : null;
  };

  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  if (read.kind === 'signedOut') {
    // Returns them here afterwards, with the whole query intact — losing it
    // would drop the state and challenge and break the app's flow silently.
    const query = new URLSearchParams(
      Object.entries(search).flatMap(([key, value]) =>
        typeof value === 'string' ? [[key, value] as [string, string]] : [],
      ),
    );
    redirect(
      signInUrl(`/store/${handle}/oauth/authorize?${query.toString()}`),
    );
  }
  const { session } = read;

  const clientId = one('client_id');
  const redirectUri = one('redirect_uri');

  if (!clientId || !redirectUri) {
    return (
      <ErrorState
        pageTitle="error.page.installApp"
        title="error.install.incomplete"
        message="error.install.incomplete.body"
        hint="error.hint.newInstallLink"
        backUrl={`/store/${handle}/settings/apps`}
      />
    );
  }

  let consent: AppConsentDto;
  try {
    const scope = one('scope') ?? '';
    const response = await apiFetch<{
      app: { name: string; handle: string; appUrl: string | null };
      scopes: AppConsentDto['scopes'];
      alreadyInstalled: boolean;
      rightsMissing: readonly string[];
      redirectUri: string;
      state: string | null;
      codeChallenge: string | null;
      codeChallengeMethod: string | null;
    }>(
      `/oauth/authorize?client_id=${encodeURIComponent(clientId)}` +
        `&redirect_uri=${encodeURIComponent(redirectUri)}` +
        `&scope=${encodeURIComponent(scope)}` +
        `&state=${encodeURIComponent(one('state') ?? '')}` +
        `&code_challenge=${encodeURIComponent(one('code_challenge') ?? '')}` +
        `&code_challenge_method=${encodeURIComponent(one('code_challenge_method') ?? '')}`,
    );

    consent = {
      clientId,
      appName: response.data.app.name,
      appHandle: response.data.app.handle,
      appUrl: response.data.app.appUrl,
      redirectUri: response.data.redirectUri,
      scopes: response.data.scopes,
      alreadyInstalled: response.data.alreadyInstalled,
      rightsMissing: response.data.rightsMissing,
      state: response.data.state,
      codeChallenge: response.data.codeChallenge,
      codeChallengeMethod: response.data.codeChallengeMethod,
    };
  } catch (error) {
    // Shown here rather than redirected. Sending an error to a URI we have not
    // verified is the same disclosure as sending a code there.
    return (
      <ErrorState
        pageTitle="error.page.installApp"
        title="error.install.refused"
        {...refusal(error)}
        backUrl={`/store/${handle}/settings/apps`}
      />
    );
  }

  return (
    <AppConsent
      handle={handle}
      consent={consent}
      canInstall={session.permissions.includes('store.apps.manage')}
    />
  );
});
