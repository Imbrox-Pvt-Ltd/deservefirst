/**
 * Web · app/organization/[orgId]/settings/network-policies/[[...policy]]/page.tsx
 * The addresses an organization lets in, outside every store: the list, and one policy.
 * Layer: web.
 */

import { OrganizationSecurityPage } from '../../../../../../components/security/OrganizationSecurityPage';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { keepOpen } from '../../../../../../lib/keep-open';

type Props = { readonly params: Promise<{ orgId: string; policy?: string[] }> };

export default adminScreen('/organization/:orgId/settings/network-policies/*policy', keepOpen(async ({ params }: Props) => {
  const { orgId, policy } = await params;
  return OrganizationSecurityPage({ orgId, section: 'network-policies', rest: policy ?? [] });
}, async ({ params }) => ((await params).policy ?? []).join('/')));
