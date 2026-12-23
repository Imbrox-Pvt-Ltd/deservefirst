/**
 * Web · app/platform/search/page.tsx
 * Where the operator's top-bar search lands.
 * Layer: web.
 */

import { PlatformSearch, type ModuleMatches } from '../../../components/platform/PlatformSearch';
import { refusal } from '../../../lib/api';
import { filterModules } from '../../../lib/module-release';
import { moduleStates } from '../../../lib/module-states';
import { findPlatformStores } from '../../actions/platform-modules';

async function matchingModules(query: string): Promise<ModuleMatches> {
  try {
    return { ok: true, modules: filterModules(await moduleStates(), query, null) };
  } catch (error) {
    return { ok: false, error: refusal(error) };
  }
}

export default async function PlatformSearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = (await searchParams).query;
  const query = typeof raw === 'string' ? raw.trim() : '';
  if (query === '') return <PlatformSearch query="" found={null} />;

  const [modules, stores] = await Promise.all([
    matchingModules(query),
    findPlatformStores(query, null),
  ]);
  return <PlatformSearch query={query} found={{ modules, stores }} />;
}
