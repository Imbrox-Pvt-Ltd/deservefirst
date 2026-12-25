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
import { adminScreen } from '../../../../lib/admin-screen';
import { refusal } from '../../../../lib/api';
import { keepOpen } from '../../../../lib/keep-open';
import { moduleStates } from '../../../../lib/module-states';
import { readerLocale } from '../../../../lib/reader-locale';
import type { PlatformModuleStateDto } from '../../../../lib/types';
import { listModuleHistory } from '../../../actions/platform-module-history';
import { listModuleStores } from '../../../actions/platform-modules';

export default adminScreen('/platform/modules/:moduleId', keepOpen(async function PlatformModulePage({
  params,
}: {
  params: Promise<{ moduleId: string }>;
}) {
  const moduleId = decodeURIComponent((await params).moduleId);
  let modules: readonly PlatformModuleStateDto[];
  try {
    modules = await moduleStates();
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

  // Neither is fatal: a module must be possible to turn off while its list or its
  // history is unreadable. Each says so in its own place on the page.
  const [stores, history, locale] = await Promise.all([
    found.switchable ? listModuleStores(moduleId, '', null) : null,
    listModuleHistory(moduleId, null),
    readerLocale(),
  ]);

  return (
    <PlatformModuleDetail
      key={moduleId}
      module={found}
      modules={modules}
      stores={stores?.ok ? stores : null}
      storesError={stores && !stores.ok ? stores.error : null}
      history={history}
      locale={locale}
    />
  );
}));
