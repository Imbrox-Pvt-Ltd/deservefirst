'use client';

/**
 * Web · components/partners/PageTurner.tsx
 * Older and newer, for a partner's list. The place is in the address, so it can
 * be sent and reloaded. Nothing is drawn while everything fits on one page.
 * Layer: web.
 */

import { usePathname, useRouter } from 'next/navigation';

import { LIST_QUERY_PARAMS, type Connection } from '@deservefirst/contracts';
import { Box, Pagination } from '@deservefirst/ui';

export function PageTurner({ pageInfo }: { readonly pageInfo: Connection<unknown>['pageInfo'] }) {
  const router = useRouter();
  const pathname = usePathname();
  if (!pageInfo.hasNextPage && !pageInfo.hasPreviousPage) return null;
  const turn = (name: string, cursor: string | null) => {
    if (cursor) router.push(`${pathname}?${new URLSearchParams({ [name]: cursor })}`);
  };
  return (
    <Box padding="300">
      <Pagination
        hasPrevious={pageInfo.hasPreviousPage}
        hasNext={pageInfo.hasNextPage}
        onPrevious={() => turn(LIST_QUERY_PARAMS.before, pageInfo.startCursor)}
        onNext={() => turn(LIST_QUERY_PARAMS.cursor, pageInfo.endCursor)}
      />
    </Box>
  );
}
