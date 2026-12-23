'use client';

/**
 * Web · components/platform/use-operator-list.ts
 * URL-held list state and the status chooser, for the operator's two lists.
 * Layer: web.
 */

import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import { enumLabel, useListState, useTranslate } from '@deservefirst/ui';

export function useOperatorList(namespace: string, statuses: readonly string[]) {
  const t = useTranslate();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const state = useListState({
    searchParams: new URLSearchParams(searchParams.toString()),
    pathname,
    navigate: (url, options) =>
      options.replace ? router.replace(url, { scroll: false }) : router.push(url),
  });

  const filterChoices = [
    {
      key: 'status',
      label: t('platform.column.status'),
      options: statuses.map((value) => ({ value, label: enumLabel(t, namespace, value) })),
      onSelect: (value: string) => state.setFilter({ field: 'status', operator: ':', value }),
    },
  ];

  return { t, router, state, filterChoices };
}
