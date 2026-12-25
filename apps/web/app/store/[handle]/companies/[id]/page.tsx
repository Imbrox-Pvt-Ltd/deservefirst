/**
 * Web · app/store/[handle]/companies/[id]/page.tsx
 * One company: locations, terms and the people who may act for it.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { CompanyDetail } from '../../../../../components/CompanyDetail';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../lib/api';
import { keepOpen } from '../../../../../lib/keep-open';
import type { CompanyDto, CustomerDto } from '../../../../../lib/types';

export default adminScreen('/store/:handle/companies/:id', keepOpen(async function CompanyPage({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const [company, customers] = await Promise.all([
      apiFetch<CompanyDto>(`/customers/companies/${id}/detail`),
      // The people who could be made contacts. Capped, and the cap is visible in
      // the select rather than pretended away — a very large customer base wants
      // a search here, not a longer list.
      apiFetch<CustomerDto[]>('/customers/customers?limit=250'),
    ]);

    return (
      <CompanyDetail handle={handle} company={company.data} customers={customers.data} />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="nav.store.companies"
        title="error.load"
        resource="error.resource.company"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}));
