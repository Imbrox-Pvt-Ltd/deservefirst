/**
 * Web · app/uploads/[handle]/theme/route.ts
 * A theme archive, added to the store's drafts.
 *
 * Not a server action: those are held whole in memory and capped at one
 * megabyte, for every action at once. What is checked before a byte is passed
 * on is in `lib/pass-upload.ts`.
 * Layer: web.
 */

import { passUpload } from '../../../../lib/pass-upload';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ handle: string }> },
): Promise<Response> {
  const { handle } = await params;
  return passUpload(request, handle, 'POST', '/storefront/editor/themes');
}
