/**
 * Web · app/uploads/[handle]/route.ts
 * A file for the library, new or in place of one that is there.
 *
 * What is checked before a byte is passed on is in `lib/pass-upload.ts`.
 * Layer: web.
 */

import { passUpload, uploadOutcome } from '../../../lib/pass-upload';

/** How an upload ended, for a browser whose connection was cut before it heard. */
export const GET = uploadOutcome;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ handle: string }> },
): Promise<Response> {
  const { handle } = await params;
  const asked = new URL(request.url).searchParams;
  const replaces = asked.get('replaces');
  return replaces
    ? passUpload(
        request,
        handle,
        'PUT',
        `/files/files/${encodeURIComponent(replaces)}/content?version=${encodeURIComponent(asked.get('version') ?? '')}`,
      )
    : passUpload(request, handle, 'POST', `/files/uploads?name=${encodeURIComponent(asked.get('name') ?? '')}`);
}
