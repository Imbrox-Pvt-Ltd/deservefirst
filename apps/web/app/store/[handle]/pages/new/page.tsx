/**
 * Web · app/store/[handle]/pages/new/page.tsx
 * Add page — draft-on-enter into the full page editor (§3.11 / B17-001).
 * Layer: web.
 */

import { BeginCreate } from '../../../../../components/BeginCreate';

export default async function NewPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return <BeginCreate kind="page" handle={handle} />;
}
