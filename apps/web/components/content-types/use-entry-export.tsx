'use client';

/**
 * Web · components/content-types/use-entry-export.tsx
 * Export, for the list of a content type's entries.
 *
 * It takes what the list shows: its search and its filters, all pages.
 * Layer: web.
 */

import { useRef, useState } from 'react';

import { Banner, Text, useTranslate } from '@deservefirst/ui';

import { exportEntries } from '../../app/actions/entry-imports';
import { attempt } from '../../lib/content-attempt';
import { saveCsv } from '../../lib/save-csv';
import { useRefusalText, type Refusal } from '../content/SaveFrame';

export function useEntryExport({ typeId, typeKey, search }: {
  readonly typeId: string;
  /** The type's own key: it names the file. */
  readonly typeKey: string;
  /** What the list was asked with, its view already spelled out. */
  readonly search: string;
}) {
  const t = useTranslate();
  const words = useRefusalText();
  const busy = useRef(false);
  const [running, setRunning] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);

  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    setRunning(true);
    setRefusal(null);
    let csv = '';
    let after: string | null = null;
    do {
      const result = await attempt(() => exportEntries(typeId, search, after));
      if (!result.data) {
        setRefusal(result);
        break;
      }
      csv += result.data.csv;
      after = result.data.after;
      if (after === null) saveCsv(csv, typeKey);
    } while (after !== null);
    busy.current = false;
    setRunning(false);
  };

  return {
    run: () => void run(),
    note: (
      <div role="status" style={running || refusal ? { padding: '16px 16px 0' } : undefined}>
        {running ? <Text as="p" tone="subdued">{t('entryImport.exporting')}</Text> : null}
        {refusal ? (
          <Banner tone="critical" onDismiss={() => setRefusal(null)}>
            <Text as="p">{words(refusal)}</Text>
          </Banner>
        ) : null}
      </div>
    ),
  };
}
