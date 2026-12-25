/**
 * Web · app/store/[handle]/pages/[id]/preview/page.tsx
 * Preview: asks for a fresh signed link to this page and goes there.
 *
 * An address rather than a button with a script behind it, so the new tab opens
 * as any link does. The link is asked for on the way through, so the short-lived
 * proof is never written into the editor's own page.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { storePaths } from '@deservefirst/contracts';

import { ErrorState } from '../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { refusal } from '../../../../../../lib/api';
import { previewUrl } from '../../../../../../lib/content-admin-read';

export default adminScreen('/store/:handle/pages/:id/preview', async function PagePreview({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  let url: string;
  try {
    url = await previewUrl('pages', id);
  } catch (error) {
    return (
      <ErrorState
        pageTitle="cms.preview"
        title="error.load"
        resource="error.resource.page"
        {...refusal(error)}
        backUrl={storePaths.page(handle, id)}
      />
    );
  }
  // Outside the try: a redirect travels as a throw.
  redirect(url);
});
