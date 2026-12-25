/**
 * Web · app/platform/page.tsx
 * The operator's landing page.
 * Layer: web.
 */

import { PlatformHome } from '../../components/platform/PlatformHome';
import { adminScreen } from '../../lib/admin-screen';
import { apiFetch, refusal } from '../../lib/api';
import type { PlatformModuleStateDto } from '../../lib/types';

export default adminScreen('/platform', async function PlatformHomePage() {
  try {
    const { data } = await apiFetch<PlatformModuleStateDto[]>('/platform/module-states');
    return <PlatformHome modules={data} error={null} />;
  } catch (error) {
    return <PlatformHome modules={null} error={refusal(error)} />;
  }
});
