/**
 * Web · app/dashboard/[orgId]/page.tsx
 * The Dev Dashboard's front door.
 *
 * Stores is the only surface this batch builds, so the root goes straight there
 * rather than rendering a landing page of links to things that do not exist
 * yet. A redirect is honest about having one destination; a dashboard of dead
 * tiles is not.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';

export default async function DeveloperHome({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  redirect(developerPaths.stores(orgId));
}
