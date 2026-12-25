'use client';

/**
 * Web · components/FileScreen.tsx
 * One file at an address of its own. The way out is the list as it was left:
 * its folder and filter travel in the address.
 * Layer: web.
 */

import { toast, useTranslate } from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import type { FileLimitsDto } from '../lib/media';
import { DeleteFiles } from './DeleteFiles';
import { FileDetails } from './FileDetails';
import { useGuardedPush } from './platform/UnsavedGuard';

export function FileScreen({ handle, id, back, locale, canManage, limits }: {
  readonly handle: string;
  readonly id: string;
  readonly back: string;
  readonly locale: string;
  readonly canManage: boolean;
  readonly limits: FileLimitsDto;
}) {
  const t = useTranslate();
  const router = useRouter();
  const go = useGuardedPush();
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <FileDetails
        alone
        handle={handle}
        id={id}
        locale={locale}
        canManage={canManage}
        limits={limits}
        onClose={() => go(back)}
        onChanged={() => router.refresh()}
        onDelete={() => setDeleting(true)}
      />
      {deleting ? (
        <DeleteFiles
          handle={handle}
          ids={[id]}
          onClose={() => setDeleting(false)}
          onDeleted={() => {
            toast(t('files.deleted.one'));
            router.replace(back);
          }}
        />
      ) : null}
    </>
  );
}
