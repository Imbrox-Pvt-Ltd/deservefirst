/**
 * Web · app/partners/signup/create-organization/page.tsx
 * The partner organisation wizard.
 *
 * One path for all three steps, matching the captured reference — see the
 * component for why the position is not in the URL.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { adminScreen } from '../../../../lib/admin-screen';
import { signInUrl } from '../../../../lib/auth-entry';

import { CreateOrganization } from '../../../../components/partners/CreateOrganization';
import { SessionUnreadable } from '../../../../components/SessionUnreadable';
import { keepOpen } from '../../../../lib/keep-open';
import { countriesByName, likelyCountry } from '../../../../lib/partner-profile';
import { readSession } from '../../../../lib/stores';

export default adminScreen('/partners/signup/create-organization', keepOpen(async function CreateOrganizationPage() {
  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  if (read.kind === 'signedOut') {
    redirect(
      signInUrl('/partners/signup/create-organization', 'partner'),
    );
  }

  const [countries, firstCountry] = await Promise.all([countriesByName(), likelyCountry()]);
  return <CreateOrganization countries={countries} firstCountry={firstCountry} />;
}));
