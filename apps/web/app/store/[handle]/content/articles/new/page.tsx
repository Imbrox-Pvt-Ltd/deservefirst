/**
 * Web · app/store/[handle]/content/articles/new/page.tsx
 * Add blog post — draft-on-enter into the full editor (§3.11 / B17-001).
 * Layer: web.
 */

import { BeginCreate } from '../../../../../../components/BeginCreate';

export default async function NewPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return <BeginCreate kind="blog-post" handle={handle} />;
}
