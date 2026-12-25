/**
 * Web · app/store/[handle]/[...section]/page.tsx
 * Catches store paths that no module provides a screen for.
 *
 * The navigation shows the product's whole information architecture, including
 * sections no module in this install implements yet (§8.2). Those entries are
 * therefore reachable on purpose, and reaching one must not look like a broken
 * application — the default 404 says "this address is wrong", which is a
 * different and more alarming claim than "this part is not installed".
 *
 * More specific routes always win in the App Router, so this only ever renders
 * for paths nothing else claimed.
 * Layer: web.
 */

import { notFound, redirect } from 'next/navigation';

import { coreNavigation, type NavItem } from '@deservefirst/contracts';

import { UnbuiltSection } from '../../../../components/UnbuiltSection';
import { adminScreen } from '../../../../lib/admin-screen';
import { SCREENS } from '../../../../lib/screen-rights';

/** The nav entry at a path, so the placeholder is titled as the menu is. */
function findEntry(handle: string, pathname: string): NavItem | undefined {
  const candidates: NavItem[] = [];

  for (const section of coreNavigation(handle)) {
    for (const item of section.items) {
      candidates.push(item);
      for (const child of item.children ?? []) candidates.push(child as NavItem);
    }
  }

  // Exactly the entry's own address: what lies further along is no screen of
  // ours, and saying "this part is not installed" of a typo would be untrue.
  return candidates.find((item) => item.path.split('?')[0] === pathname);
}

export default adminScreen('/store/:handle/*section', async function UnbuiltSectionPage({
  params,
}: {
  params: Promise<{ handle: string; section: string[] }>;
}) {
  const { handle, section } = await params;
  const pathname = `/store/${handle}/${section.join('/')}`;
  const entry = findEntry(handle, pathname);

  // A path that is not in the navigation at all is a genuine 404. Only declared
  // sections get the softer explanation — otherwise every typo would be
  // reassured that nothing is wrong.
  if (!entry) notFound();

  // There is a screen for it: the address was only written another way, with
  // escaped letters, which the router does not match. Its plain form is matched.
  if (Object.hasOwn(SCREENS, `/store/:handle/${section.join('/')}`)) redirect(pathname);

  return <UnbuiltSection title={entry.label} />;
});
