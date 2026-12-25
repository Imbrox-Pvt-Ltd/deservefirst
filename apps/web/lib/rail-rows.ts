/**
 * Web · lib/rail-rows.ts
 * What modules declared for a partner's or a developer's rail, as the composer
 * takes it.
 * Layer: web/lib.
 */

import type { ContributedNavItem } from '@deservefirst/ui';

import type { NavigationDto } from './types';

export const railRows = (contributed: readonly NavigationDto[]): ContributedNavItem[] =>
  contributed.map((item) => ({
    // A module says which group its row is in: getting paid belongs to the
    // organization, not beside the work.
    section: item.section === 'admin' ? 'admin' : 'primary',
    position: item.position,
    ...(item.parentId === undefined ? {} : { parentId: item.parentId }),
    item: {
      id: item.id,
      label: item.label,
      ...(item.labelKey === undefined ? {} : { labelKey: item.labelKey }),
      path: item.path,
      permission: item.permission,
      icon: item.icon,
    },
  }));
