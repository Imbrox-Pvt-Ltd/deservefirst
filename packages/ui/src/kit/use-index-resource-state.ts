'use client';

/**
 * UI · kit/use-index-resource-state.ts
 * Which rows are selected.
 *
 * Kept OUTSIDE the table because the table is re-rendered by whatever reloads
 * the rows, and selection that lives inside it is selection that a background
 * refresh can silently drop. A bulk "delete" acting on a set that was cleared
 * half a second ago is the worst version of that.
 *
 * "All" is a distinct state from "every row on this page". A filtered list can
 * have 10,000 matches and 50 rows loaded, and a caller that only ever sees ids
 * cannot tell the difference between "these 50" and "all of them" — which is
 * exactly the distinction a bulk action needs before it runs.
 * Layer: ui.
 */

import { useCallback, useMemo, useState } from 'react';

export interface IndexResourceState {
  readonly selectedResources: readonly string[];
  /** `true` means every match, not merely every loaded row. */
  readonly allResourcesSelected: boolean;
  readonly handleSelectionChange: (
    mode: 'page' | 'all' | 'single',
    selected: boolean,
    id?: string,
  ) => void;
  readonly clearSelection: () => void;
}

export function useIndexResourceState(
  resources: readonly { readonly id: string }[],
): IndexResourceState {
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [allSelected, setAllSelected] = useState(false);

  const ids = useMemo(() => resources.map((resource) => resource.id), [resources]);

  const handleSelectionChange = useCallback(
    (mode: 'page' | 'all' | 'single', isSelected: boolean, id?: string) => {
      if (mode === 'all') {
        setAllSelected(isSelected);
        setSelected(isSelected ? ids : []);
        return;
      }

      if (mode === 'page') {
        // Ticking the header selects this page. It does NOT claim every match —
        // that is the separate "select all N" affordance.
        setAllSelected(false);
        setSelected(isSelected ? ids : []);
        return;
      }

      if (!id) return;
      setAllSelected(false);
      setSelected((current) =>
        isSelected ? [...current, id] : current.filter((existing) => existing !== id),
      );
    },
    [ids],
  );

  /** A row that is no longer shown is not picked, or an action would reach what nobody sees. */
  const present = useMemo(() => selected.filter((id) => ids.includes(id)), [selected, ids]);

  const clearSelection = useCallback(() => {
    setSelected([]);
    setAllSelected(false);
  }, []);

  return { selectedResources: present, allResourcesSelected: allSelected, handleSelectionChange, clearSelection };
}
