/**
 * Web · app/store/[handle]/requests/[id]/page.tsx
 * The quoting screen. Fetches the request with its lines — the generic reader
 * deliberately does not load lines for the list, so the detail uses the module's
 * own endpoint.
 * Layer: web.
 */

import { ErrorState } from '../../../../../components/ErrorState';
import { RequestDetail } from '../../../../../components/RequestDetail';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../lib/api';
import { keepOpen } from '../../../../../lib/keep-open';
import type { RequestDto } from '../../../../../lib/types';

export default adminScreen('/store/:handle/requests/:id', keepOpen(async function RequestDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle, id } = await params;
  const search = await searchParams;

  try {
    const response = await apiFetch<RequestDto>(`/orders/requests/${id}/detail`);
    /**
     * The demo extension, so the sandbox can be seen working.
     *
     * `?extension=hostile` loads one that misbehaves on purpose — a component
     * outside the vocabulary, a prop carrying markup, and an attempt to reach
     * `document`. It is here rather than in a test because the interesting
     * claim is what a merchant SEES when an extension turns hostile.
     */
    const which = typeof search.extension === 'string' ? search.extension : 'demo';
    const extensionUrl = which === 'none' ? null : `/extensions/${which === 'hostile' ? 'hostile' : 'demo'}.js`;

    return (
      <RequestDetail handle={handle} request={response.data} extensionUrl={extensionUrl} />
    );
  } catch (error) {
    const notFound = isNotFound(error);
    return (
      <ErrorState
        pageTitle="nav.store.requests"
        backUrl={`/store/${handle}/requests`}
        tone={notFound ? 'warning' : 'critical'}
        title={notFound ? 'error.notFound' : 'error.load'}
        resource="error.resource.request"
        {...refusal(error)}
        {...(notFound ? { message: 'error.notFound.body', messageValues: undefined } : {})}
      />
    );
  }
}));
