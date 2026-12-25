/**
 * Web · app/store/[handle]/email_templates/[name]/edit/page.tsx
 * The words of one email the store sends.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { EmailTemplateEditor } from '../../../../../../components/EmailTemplateEditor';
import { ErrorState } from '../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../lib/api';
import { keepOpen } from '../../../../../../lib/keep-open';
import { currentSession } from '../../../../../../lib/stores';
import type { EmailTemplateDto } from '../../../../../../lib/types';

export default adminScreen('/store/:handle/email_templates/:name/edit', keepOpen(async function EmailTemplatePage({
  params,
}: {
  params: Promise<{ handle: string; name: string }>;
}) {
  const { handle, name } = await params;
  try {
    const session = await currentSession();
    const { data } = await apiFetch<EmailTemplateDto>(`/storefront/notifications/${encodeURIComponent(name)}/template`);
    return (
      <EmailTemplateEditor
        key={name}
        handle={handle}
        template={data}
        canManage={session?.permissions.includes('store.settings.manage') ?? false}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="emailTemplate.title"
        title="error.load"
        resource="error.resource.emailTemplate"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}));
