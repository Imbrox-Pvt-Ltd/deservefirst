/**
 * Web · app/store/[handle]/pages/new/page.tsx
 * Add page: the editor with nothing in it. No record exists until Save.
 * Layer: web.
 */

import { PageEditor } from '../../../../../components/PageEditor';
import { alternateTemplates, storeClock } from '../../../../../lib/content-admin-read';

export default async function NewPagePage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const [templates, clock] = await Promise.all([alternateTemplates('page'), storeClock()]);
  return <PageEditor key="new" handle={handle} page={null} templates={templates} clock={clock} />;
}
