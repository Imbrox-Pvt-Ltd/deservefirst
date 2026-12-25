/**
 * Web · app/platform/modules/page.tsx
 * Every module and its release state.
 *
 * A failed read is an error, never an empty list. This page used to swallow it
 * so that the console would still open, and what opened said the platform had no
 * modules — on the screen an operator reaches for when something is wrong.
 * Layer: web.
 */

import { PlatformModules } from '../../../components/PlatformModules';
import { PlatformLoadError } from '../../../components/platform/PlatformLoadError';
import { adminScreen } from '../../../lib/admin-screen';
import { refusal } from '../../../lib/api';
import { keepOpen } from '../../../lib/keep-open';
import { isReleaseState } from '../../../lib/module-release';
import { moduleStates } from '../../../lib/module-states';
import type { PlatformModuleStateDto } from '../../../lib/types';

export default adminScreen('/platform/modules', keepOpen(async function PlatformModulesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { query, state } = await searchParams;
  let modules: readonly PlatformModuleStateDto[];
  try {
    modules = await moduleStates();
  } catch (error) {
    return (
      <PlatformLoadError
        titleKey="page.modules"
        resourceKey="platform.resource.modules"
        error={refusal(error)}
      />
    );
  }

  return (
    <PlatformModules
      modules={modules}
      initialQuery={typeof query === 'string' ? query : ''}
      initialState={isReleaseState(state) ? state : null}
    />
  );
}));
