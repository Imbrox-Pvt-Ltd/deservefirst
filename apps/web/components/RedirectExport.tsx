'use client';

/**
 * Web · components/RedirectExport.tsx
 * Which redirects to take away, and as which kind of file.
 *
 * Both kinds are read back by the import. The one for spreadsheets begins with
 * a mark that tells them the text is UTF-8; without it an accent is garbled.
 * Layer: web.
 */

import { Banner, BlockStack, Modal, Text, useTranslate } from '@deservefirst/ui';
import { useState } from 'react';

import { exportRedirects } from '../app/actions/redirect-editing';
import type { RedirectResult } from '../app/actions/redirects';
import { Choices } from './Choices';
import { useFormWork } from './platform/use-form-work';

type Which = 'page' | 'all' | 'selected';

export function RedirectExport({
  page,
  selected,
  explain,
  onClose,
}: {
  /** The rules on the screen. */
  readonly page: readonly string[];
  readonly selected: readonly string[];
  readonly explain: (result: RedirectResult) => string;
  readonly onClose: () => void;
}) {
  const t = useTranslate();
  const [which, setWhich] = useState<Which>(selected.length > 0 ? 'selected' : 'all');
  const [kind, setKind] = useState<'spreadsheet' | 'plain'>('spreadsheet');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);

  const download = () =>
    startTransition(async () => {
      setError(null);
      const result = await exportRedirects(which === 'all' ? undefined : which === 'page' ? page : selected);
      if (!result.ok || result.csv === undefined) return setError(explain(result));
      const url = URL.createObjectURL(
        new Blob([kind === 'spreadsheet' ? '\ufeff' : '', result.csv], { type: 'text/csv;charset=utf-8' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = 'redirects.csv';
      link.click();
      URL.revokeObjectURL(url);
      onClose();
    });

  return (
    <Modal
      open
      title={t('redirect.export.heading')}
      onClose={onClose}
      secondaryAction={{ content: t('redirect.cancel'), onAction: onClose }}
      primaryAction={{ content: t('redirect.export.submit'), loading: pending, disabled: pending, onAction: download }}
    >
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical">
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}
        <Choices
          legend={t('redirect.export.which')}
          name="redirect-export-which"
          value={which}
          onChange={setWhich}
          options={[
            { value: 'page', label: t('redirect.export.page') },
            { value: 'all', label: t('redirect.export.all') },
            {
              value: 'selected',
              label: t('redirect.export.selected', { count: selected.length }),
              disabled: selected.length === 0,
            },
          ]}
        />
        <Choices
          legend={t('redirect.export.as')}
          name="redirect-export-as"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'spreadsheet', label: t('redirect.export.spreadsheet') },
            { value: 'plain', label: t('redirect.export.plain') },
          ]}
        />
      </BlockStack>
    </Modal>
  );
}
