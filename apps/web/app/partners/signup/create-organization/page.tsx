/**
 * Web · app/partners/signup/create-organization/page.tsx
 * The partner organisation wizard.
 *
 * One path for all three steps, matching the captured reference — see the
 * component for why the position is not in the URL.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { signInUrl } from '../../../../lib/auth-entry';

import { CreateOrganization } from '../../../../components/partners/CreateOrganization';
import { currentSession } from '../../../../lib/stores';

export default async function CreateOrganizationPage() {
  const session = await currentSession();
  if (!session) {
    redirect(
      signInUrl('/partners/signup/create-organization', 'partner'),
    );
  }

  return <CreateOrganization />;
}
