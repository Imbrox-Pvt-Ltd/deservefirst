'use client';

/**
 * Web · components/content-types/EntryTransfer.tsx
 * Export and Import, for the list of a content type's entries.
 *
 * An export takes what the list shows: its search and its filters, all pages.
 * Layer: web.
 */

import { useState } from 'react';

import { Banner, BlockStack, Box, Button, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import { exportEntries } from '../../app/actions/entry-imports';
import { attempt } from '../../lib/content-attempt';
import { saveCsv } from '../../lib/save-csv';
import { useRefusalText, type Refusal } from '../content/SaveFrame';

export function EntryTransfer({ handle, typeId, typeKey, search, mayImport }: {
  readonly handle: string;
  readonly typeId: string;
  /** The type's own key: it names the file. */
  readonly typeKey: string;
  /** What the list was asked with, its view already spelled out. */
  readonly search: string;
  readonly mayImport: boolean;
}) {
  const t = useTranslate();
  const words = useRefusalText();
  /** How many pieces have arrived. Null when none are being fetched. */
  const [pieces, setPieces] = useState<number | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);

  const run = async () => {
    setRefusal(null);
    let csv = '';
    let after: string | null = null;
    for (let piece = 1; ; piece += 1) {
      setPieces(piece);
      const result = await attempt(() => exportEntries(typeId, search, after));
      if (!result.data) {
        setRefusal(result);
        break;
      }
      csv += result.data.csv;
      after = result.data.after;
      if (after === null) {
        saveCsv(csv, typeKey);
        break;
      }
    }
    setPieces(null);
  };

  return (
    <Box padding="300" borderBlockEndWidth="025" borderColor="border">
      <BlockStack gap="200">
        <InlineStack gap="200">
          <Button size="slim" loading={pieces !== null} onClick={() => void run()}>{t('entryImport.export')}</Button>
          {mayImport ? (
            <Button size="slim" url={`/store/${handle}/content/metaobjects/${typeId}/entries/import`}>{t('entryImport.import')}</Button>
          ) : null}
        </InlineStack>
        {refusal ? (
          <Banner tone="critical" onDismiss={() => setRefusal(null)}>
            <Text as="p">{words(refusal)}</Text>
          </Banner>
        ) : null}
      </BlockStack>
    </Box>
  );
}
