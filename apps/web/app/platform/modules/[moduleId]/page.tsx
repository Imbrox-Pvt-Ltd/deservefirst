/**
 * Web · app/platform/modules/[moduleId]/page.tsx
 * One module's release, read from the overview.
 *
 * The overview rather than an endpoint for one module, because the page needs
 * the others anyway: a dependency is shown with its own name and state.
 * Layer: web.
 */

import { ErrorState } from '../../../../components/ErrorState';
import { PlatformLoadError } from '../../../../components/platform/PlatformLoadError';
import { PlatformModuleDetail } from '../../../../components/platform/PlatformModuleDetail';
import { apiFetch, refusal } from '../../../../lib/api';
import type { PlatformModuleStateDto } from '../../../../lib/types';
import { listModuleStores } from '../../../actions/platform-modules';

export default async function PlatformModulePage({
  params,
}: {
  params: Promise<{ moduleId: string }>;
}) {
  const moduleId = decodeURIComponent((await params).moduleId);
  let modules: PlatformModuleStateDto[];
  try {
    modules = (await apiFetch<PlatformModuleStateDto[]>('/platform/module-states')).data;
  } catch (error) {
    return (
      <PlatformLoadError
        titleKey="page.modules"
        resourceKey="platform.resource.modules"
        error={refusal(error)}
        backUrl="/platform/modules"
      />
    );
  }

  const found = modules.find((entry) => entry.moduleId === moduleId);
  if (!found) {
    return (
      <ErrorState
        pageTitle="page.modules"
        title="error.notFound"
        resource="platform.resource.module"
        message="platform.module.notFound"
        backUrl="/platform/modules"
      />
    );
  }

  // Not fatal: a module must be possible to turn off while its list is unreadable.
  const stores = found.switchable ? await listModuleStores(moduleId, '', null) : null;

  return (
    <PlatformModuleDetail
      key={moduleId}
      module={found}
      modules={modules}
      stores={stores?.ok ? stores : null}
      storesError={stores && !stores.ok ? stores.error : null}
    />
  );
}
