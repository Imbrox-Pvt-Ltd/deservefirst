/**
 * Web · app/store/[handle]/settings/custom_data/metaobjects/create/page.tsx
 * New content type: a ready-made one in one step, or one of their own.
 * Layer: web.
 */

import { storePaths } from '@deservefirst/contracts';
import { Page } from '@deservefirst/ui';

import { ErrorState } from '../../../../../../../components/ErrorState';
import { NewTypeForm } from '../../../../../../../components/content-types/NewTypeForm';
import { ReadyMadeTypes } from '../../../../../../../components/content-types/ReadyMadeTypes';
import { adminScreen } from '../../../../../../../lib/admin-screen';
import { apiFetch } from '../../../../../../../lib/api';
import { keepOpen } from '../../../../../../../lib/keep-open';
import { currentSession } from '../../../../../../../lib/stores';

export default adminScreen('/store/:handle/settings/custom_data/metaobjects/create', keepOpen(async function NewPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const session = await currentSession();
  if (!session?.permissions.includes('content.definitions.manage')) {
    return (
      <ErrorState
        pageTitle="metaobjects.add"
        title="cms.readOnly.title"
        message="newType.readOnly"
        backUrl={storePaths.metaobjects(handle)}
      />
    );
  }
  // Unread, the names are only not known to be taken; the API still refuses one that is.
  const types = await apiFetch<readonly { readonly id: string; readonly name: string; readonly type: string }[]>(
    '/content/metaobject-definitions?limit=250',
  ).then(({ data }) => data.map(({ id, name, type }) => ({ id, name, type })), () => []);
  return (
    <>
      <NewTypeForm handle={handle} contentTypes={types} />
      <Page>
        <ReadyMadeTypes handle={handle} taken={types.map(({ type }) => type)} />
      </Page>
    </>
  );
}));
