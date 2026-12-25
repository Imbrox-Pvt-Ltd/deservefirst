/**
 * Web · app/organization/[orgId]/settings/organization-account/security/[[...part]]/page.tsx
 * How everybody of an organization signs in, and its activity, outside every store.
 * Layer: web.
 */

import { OrganizationSecurityPage } from '../../../../../../../components/security/OrganizationSecurityPage';
import { adminScreen } from '../../../../../../../lib/admin-screen';
import { keepOpen } from '../../../../../../../lib/keep-open';

type Props = { readonly params: Promise<{ orgId: string; part?: string[] }> };

export default adminScreen('/organization/:orgId/settings/organization-account/security/*part', keepOpen(async ({ params }: Props) => {
  const { orgId, part } = await params;
  return OrganizationSecurityPage({ orgId, section: 'security', rest: part ?? [] });
}, async ({ params }) => ((await params).part ?? []).join('/')));
