/**
 * Web · app/organization/[orgId]/settings/partner-program/page.tsx
 * The session's own organization as a partner. Any other id is not found, as on
 * the organization's own page.
 * Layer: web.
 */

import { notFound, redirect } from 'next/navigation';

import { organizationPaths } from '@deservefirst/contracts';

import { ErrorState } from '../../../../../components/ErrorState';
import type { OrganizationProfileDto } from '../../../../../components/OrganizationDetails';
import { PartnerProgram } from '../../../../../components/partners/PartnerProgram';
import { SessionUnreadable } from '../../../../../components/SessionUnreadable';
import { StandaloneMain } from '../../../../../components/StandaloneMain';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../lib/api';
import { signInUrl } from '../../../../../lib/auth-entry';
import { underPartner } from '../../../../../lib/partner-read';
import { keepOpen } from '../../../../../lib/keep-open';
import type { PartnerFiguresDto } from '../../../../../lib/partner-records';
import { readSession } from '../../../../../lib/stores';
import type { PartnerSummaryDto } from '../../../../../lib/types';

export default adminScreen('/organization/:orgId/settings/partner-program', keepOpen(async function PartnerProgramPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  if (read.kind === 'signedOut') redirect(signInUrl());

  let organization: OrganizationProfileDto;
  let partners: PartnerSummaryDto[];
  try {
    [organization, partners] = await Promise.all([
      apiFetch<OrganizationProfileDto>('/auth/organization').then(({ data }) => data),
      apiFetch<PartnerSummaryDto[]>('/partners').then(({ data }) => data),
    ]);
  } catch (error) {
    if (isNotFound(error)) notFound();
    return <ErrorState title="error.load" resource="error.resource.partners" pageTitle="org.program.title" {...refusal(error)} />;
  }
  if (organization.id !== orgId) notFound();

  const partner = partners.find(({ organizationId }) => organizationId === orgId) ?? null;
  const figures = partner && (await apiFetch<PartnerFiguresDto>(underPartner(partner.id, '/distribution/figures'))
    .then(({ data }) => data, () => null));

  return (
    <StandaloneMain titleKey="org.program.title">
      <PartnerProgram
        partner={partner}
        figures={figures}
        hasOthers={partners.length > 0}
        backTo={organizationPaths.details(orgId)}
      />
    </StandaloneMain>
  );
}));
