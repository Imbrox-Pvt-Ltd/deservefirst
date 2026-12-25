/**
 * Web · app/platform/search/page.tsx
 * Where the operator's top-bar search lands.
 * Layer: web.
 */

import { PlatformSearch, type ModuleMatches, type PeopleMatches } from '../../../components/platform/PlatformSearch';
import { adminScreen } from '../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../lib/api';
import { filterModules } from '../../../lib/module-release';
import { moduleStates } from '../../../lib/module-states';
import type { PlatformUserDto } from '../../../lib/platform-tenancy';
import { currentSession } from '../../../lib/stores';
import { findPlatformStores } from '../../actions/platform-modules';

async function matchingModules(query: string): Promise<ModuleMatches> {
  try {
    return { ok: true, modules: filterModules(await moduleStates(), query, null) };
  } catch (error) {
    return { ok: false, error: refusal(error) };
  }
}

async function matchingPeople(query: string): Promise<PeopleMatches> {
  try {
    const { data, meta } = await apiFetch<PlatformUserDto[]>(
      `/platform/users?query=${encodeURIComponent(query)}`,
    );
    return { ok: true, people: data, more: meta.pagination?.hasNextPage ?? false };
  } catch (error) {
    return { ok: false, error: refusal(error) };
  }
}

export default adminScreen('/platform/search', async function PlatformSearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = (await searchParams).query;
  const query = typeof raw === 'string' ? raw.trim() : '';
  if (query === '') return <PlatformSearch query="" found={null} />;

  // Its own right: an operator without it is shown no empty list of people.
  const mayRead = (await currentSession())?.permissions.includes('platform.users.read') ?? false;
  const [modules, stores, people] = await Promise.all([
    matchingModules(query),
    findPlatformStores(query, null),
    mayRead ? matchingPeople(query) : undefined,
  ]);
  return <PlatformSearch query={query} found={{ modules, stores, people }} />;
});
