'use client';

/**
 * Web · components/content/MenuItemsTo.tsx
 * What a delete does to the menus: said in the question, not found out later.
 *
 * Deleting a page leaves its menu items behind, leading nowhere. If the menus
 * cannot be read it says what would happen rather than nothing at all.
 * Layer: web.
 */

import { Text, useTranslate } from '@deservefirst/ui';
import { useEffect, useState } from 'react';

import { menuItemsTo } from '../../app/actions/content-admin';
import type { MenuLinkKind } from '../../lib/menu-items-to';

export function MenuItemsTo({ target, ids }: { target: MenuLinkKind; ids: readonly string[] }) {
  const t = useTranslate();
  const [found, setFound] = useState<Awaited<ReturnType<typeof menuItemsTo>>>({ count: 0, menus: [] });
  const wanted = ids.join(',');

  useEffect(() => {
    let current = true;
    void menuItemsTo(target, wanted.split(',')).then(
      (answer) => current && setFound(answer),
      () => current && setFound(null),
    );
    return () => {
      current = false;
    };
  }, [target, wanted]);

  if (found?.count === 0) return null;
  return (
    <Text as="p">
      {found
        ? t(found.count === 1 ? 'cms.delete.menuItem' : 'cms.delete.menuItems', {
            count: found.count,
            menus: found.menus.join(', '),
          })
        : t('cms.delete.menuItems.unknown')}
    </Text>
  );
}
