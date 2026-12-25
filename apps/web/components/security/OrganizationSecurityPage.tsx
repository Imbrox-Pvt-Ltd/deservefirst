/**
 * Web · components/security/OrganizationSecurityPage.tsx
 * Reads a security page for the organization in the address.
 *
 * The API answers for the organization of the session whatever the address
 * says. So the two are compared first, and somebody else's is not found.
 * Layer: web (server).
 */

import { notFound, redirect } from 'next/navigation';

import { organizationPaths, settingsPaths, usableTimeZone } from '@deservefirst/contracts';

import { apiFetch, isNotFound, refusal } from '../../lib/api';
import { signInUrl } from '../../lib/auth-entry';
import { readSecurityView, type SecurityView } from '../../lib/organization-security';
import { readSession } from '../../lib/stores';
import { ErrorState } from '../ErrorState';
import { SessionUnreadable } from '../SessionUnreadable';
import { StoreTime } from '../StoreTime';
import { OrganizationSecurity } from './OrganizationSecurity';

export async function OrganizationSecurityPage({ orgId, section, rest }: {
  readonly orgId: string;
  readonly section: 'security' | 'network-policies';
  readonly rest: readonly string[];
}) {
  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  if (read.kind === 'signedOut') redirect(signInUrl());
  const { session } = read;

  const places = {
    organizationId: orgId,
    security: organizationPaths.security(orgId),
    policies: organizationPaths.networkPolicies(orgId),
  };
  let own: string;
  let view: SecurityView | undefined;
  try {
    own = (await apiFetch<{ id: string }>('/auth/organization')).data.id;
    if (own === orgId) {
      view = await readSecurityView(section, rest, async (path) => (await apiFetch<never>(path)).data);
    }
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle={section === 'security' ? 'nav.settings.organizationSecurity' : 'nav.settings.networkPolicies'}
        title="error.load"
        resource="error.resource.organisation"
        {...refusal(error)}
      />
    );
  }
  // Outside the `try`: `notFound()` and `redirect()` work by throwing.
  if (own !== orgId) notFound();
  if (!view) {
    if (section === 'security') notFound();
    redirect(places.policies);
  }

  const store = session.stores.find((entry) => entry.id === session.storeId);
  return (
    <StoreTime clock={{ timeZone: usableTimeZone(store?.timeZone), locale: session.locale ?? 'en' }}>
      <OrganizationSecurity
        view={view}
        places={places}
        backTo={store ? settingsPaths.general(store.handle) : organizationPaths.details(orgId)}
      />
    </StoreTime>
  );
}
