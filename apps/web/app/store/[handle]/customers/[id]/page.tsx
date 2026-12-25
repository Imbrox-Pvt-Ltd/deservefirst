/**
 * Web · app/store/[handle]/customers/[id]/page.tsx
 * Customer detail. Uses the module's own endpoint so the display name and
 * consent state arrive already resolved.
 * Layer: web.
 */

import { CustomerDetail } from '../../../../../components/CustomerDetail';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../lib/api';
import { keepOpen } from '../../../../../lib/keep-open';
import type { CustomerDto } from '../../../../../lib/types';

export default adminScreen('/store/:handle/customers/:id', keepOpen(async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const response = await apiFetch<CustomerDto>(`/customers/customers/${id}/detail`);
    return <CustomerDetail handle={handle} customer={response.data} />;
  } catch (error) {
    const notFound = isNotFound(error);
    return (
      <ErrorState
        pageTitle="nav.store.customers"
        backUrl={`/store/${handle}/customers`}
        tone={notFound ? 'warning' : 'critical'}
        title={notFound ? 'error.notFound' : 'error.load'}
        resource="error.resource.customer"
        {...refusal(error)}
        {...(notFound ? { message: 'error.notFound.body', messageValues: undefined } : {})}
      />
    );
  }
}));
