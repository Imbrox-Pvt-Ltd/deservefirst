/**
 * Web · app/store/[handle]/content/metaobjects/new/page.tsx
 * New content type: a ready-made one in one step, or one of their own.
 * Layer: web.
 */

import { BlockStack } from '@deservefirst/ui';

import { CreateForm } from '../../../../../../components/CreateForm';
import { ReadyMadeTypes } from '../../../../../../components/content-types/ReadyMadeTypes';
import { apiFetch } from '../../../../../../lib/api';

export default async function NewPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  // Unread, the names are only not known to be taken; the API still refuses one that is.
  const taken = await apiFetch<readonly { readonly type: string }[]>('/content/metaobject-definitions?limit=250').then(
    ({ data }) => data.map(({ type }) => type),
    () => [],
  );
  return (
    <BlockStack gap="400">
      <CreateForm kind="metaobject-definition" handle={handle} />
      <ReadyMadeTypes handle={handle} taken={taken} />
    </BlockStack>
  );
}
