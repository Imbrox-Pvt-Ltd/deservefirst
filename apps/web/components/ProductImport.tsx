'use client';

/**
 * Web · components/ProductImport.tsx
 * Bringing a catalogue in from a file, and saying exactly what happened to it.
 *
 * **B17-009.** An Import control used to sit on the products list and write a
 * value into the URL that nothing read; it was removed with the note that it
 * could come back the day a route served it. This is that day, so the bar is
 * the one that removal set: the screen must not be able to claim anything it
 * did not do.
 *
 * Which is why the report is a table of LINES rather than a count. "197 of 200
 * imported" tells a merchant they have a problem and nothing about where; the
 * three rows that were refused, with their line numbers, their titles and the
 * column at fault, tell them what to edit. Refused rows are listed first for
 * the same reason — they are the only part that needs doing.
 * Layer: web.
 */

import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  IndexTable,
  InlineStack,
  Page,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

import { importProducts } from '../app/actions/products';
import { fitsInAction } from '../lib/action-limit';
import type { ProductImportReportDto } from '../lib/types';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

/** What a file has to say for this import to read it. Shown, not assumed. */
const EXAMPLE = `Handle,Title,Price,Status,Option1 Name,Option1 Value,Variant SKU,Image Src,Tags
field-shirt,Field Shirt,60.00,active,Size,Small,SHIRT-S,https://old-store.example/shirt.jpg,"Sale, Linen"
field-shirt,,60.00,,Size,Medium,SHIRT-M,,`;

export function ProductImport({ handle }: { handle: string }) {
  const t = useTranslate();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);

  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [report, setReport] = useState<ProductImportReportDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);
  useUnsavedChanges(csv !== '' && report === null);

  /**
   * The file is read here, in the browser, and its TEXT is posted.
   *
   * Not a multipart upload: this platform parses JSON and form bodies and
   * nothing else, and a parser added for one endpoint is a second thing to get
   * wrong. From the merchant's side it is still choosing a file.
   */
  const choose = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setReport(null);
    const text = await file.text();
    if (!fitsInAction(text)) {
      setError(t('import.tooLarge'));
      return;
    }
    setFileName(file.name);
    setCsv(text);
  };

  const run = () => {
    setError(null);
    setReport(null);
    if (!fitsInAction(csv)) {
      setError(t('import.tooLarge'));
      return;
    }
    startTransition(async () => {
      const result = await importProducts(handle, csv);
      if (!result.ok || !result.data) {
        setError(result.error ?? t('products.import.failed'));
        return;
      }
      setReport(result.data);
      /**
       * The file is kept, not cleared.
       *
       * A merchant with refused rows fixes them and imports again, and clearing
       * the box would make them find the file a second time. Re-importing the
       * whole corrected file is the intended move: rows that already landed are
       * refused as "already there" rather than duplicated, so only the fixed
       * ones create anything.
       *
       * That refusal was not true when this comment was first written — the
       * second import produced `cedar-desk-tidy-2` and a duplicate catalogue,
       * silently. It was found by running the same file twice.
       */
    });
  };

  /** Refused first: they are the only rows that still need something done. */
  const rows = report
    ? [...report.rows].sort((left, right) => {
        if (left.status === right.status) return left.line - right.line;
        return left.status === 'refused' ? -1 : 1;
      })
    : [];

  return (
    <Page
      title={t('products.import.title')}
      subtitle={t('products.import.subtitle')}
      backAction={{ onAction: () => router.push(`/store/${handle}/products`) }}
    >
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title={t('products.import.failed')} onDismiss={() => setError(null)}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        <Card>
          <BlockStack gap="300">
            <BlockStack gap="100">
              <Text as="h2" variant="headingMd">
                {t('products.import.file')}
              </Text>
              <Text as="p" tone="subdued" variant="bodySm">
                {t('products.import.help')}
              </Text>
            </BlockStack>

            <InlineStack gap="200" blockAlign="center">
              <input
                ref={fileInput}
                type="file"
                accept=".csv,text/csv"
                style={{ display: 'none' }}
                onChange={(event) => void choose(event.target.files?.[0] ?? null)}
              />
              <Button disabled={pending} onClick={() => fileInput.current?.click()}>
                {t('products.import.choose')}
              </Button>
              {fileName ? (
                <Text as="span" tone="subdued" variant="bodySm">
                  {fileName}
                </Text>
              ) : null}
            </InlineStack>

            {/**
              * The contents, editable.
              *
              * Not decoration: the commonest fix after a report is one price in
              * one row, and making a merchant reopen a spreadsheet, edit, save
              * as CSV and re-choose the file for that is how an import becomes
              * something they abandon halfway.
              */}
            <TextField
              label={t('products.import.contents')}
              value={csv}
              onChange={setCsv}
              autoComplete="off"
              multiline={8}
              disabled={pending}
              placeholder={EXAMPLE}
              helpText={t('products.import.columns')}
            />

            <InlineStack gap="200">
              <Button
                variant="primary"
                loading={pending}
                disabled={csv.trim() === ''}
                onClick={run}
              >
                {t('products.import.run')}
              </Button>
            </InlineStack>
          </BlockStack>
        </Card>

        {report ? (
          <BlockStack gap="300">
            <Banner
              tone={report.refused > 0 ? 'warning' : 'success'}
              title={
                report.refused > 0
                  ? t('products.import.done.partial')
                  : t('products.import.done.all')
              }
            >
              <BlockStack gap="100">
                <Text as="p">
                  {`${report.created} created · ${report.variants} variants · ${report.imaged} with images · ${report.metafields} custom fields · ${report.refused} refused · ${report.tagged} tagged · ${report.redirects} old addresses kept working`}
                </Text>
                {report.created > 0 ? (
                  <Text as="p" tone="subdued" variant="bodySm">
                    {t('products.import.drafts')}
                  </Text>
                ) : null}
              </BlockStack>
            </Banner>

            {/**
              * Columns the file carried and this import does not read.
              *
              * Shown because a dropped column is otherwise invisible — the rows
              * say created and the data is simply absent. This screen was built
              * with `Body (HTML)` silently failing to match, and every
              * description was lost while the report looked perfect.
              */}
            {report.ignoredColumns.length > 0 ? (
              <Banner tone="info" title={t('products.import.ignored')}>
                <Text as="p">{report.ignoredColumns.join(', ')}</Text>
              </Banner>
            ) : null}

            {/**
              * Collections the file named and this store does not have.
              *
              * Named rather than created: a spreadsheet cell is not a decision
              * to add structure to a store, and a typo would otherwise leave a
              * merchant with a collection to find and delete. Either they meant
              * an existing one and misspelled it, or they have one to make.
              */}
            {/**
              * Combinations the option matrix produced that the file never
              * priced. A file listing Small/Ecru and Medium/Indigo implies four
              * shirts, and the two nobody wrote a row for are on sale at the
              * product's own price — which a merchant should hear from us
              * rather than from an order.
              */}
            {report.variantsNotPriced > 0 ? (
              <Banner tone="warning" title={t('products.import.variants.unpriced')}>
                <Text as="p">
                  {`${report.variantsNotPriced} — they exist at the product's own price until you set one.`}
                </Text>
              </Banner>
            ) : null}

            {/**
              * Metafield columns this store has no definition for.
              *
              * Named rather than created — the import does not invent schema
              * from a spreadsheet header, because unlike a stray collection a
              * definition invented from a typo is a field every product form
              * then shows.
              */}
            {report.metafieldsWithoutDefinition.length > 0 ? (
              <Banner tone="info" title={t('products.import.metafields.undefined')}>
                <Text as="p">{report.metafieldsWithoutDefinition.join(', ')}</Text>
              </Banner>
            ) : null}

            {report.collectionsNotFound.length > 0 ? (
              <Banner tone="info" title={t('products.import.collections.missing')}>
                <Text as="p">{report.collectionsNotFound.join(', ')}</Text>
              </Banner>
            ) : null}

            <Card padding="0">
              <IndexTable
                resourceName={{ singular: 'row', plural: 'rows' }}
                itemCount={rows.length}
                headings={[{ title: t('import.column.line') }, { title: t('import.column.product') }, { title: t('import.column.result') }]}
              >
                {rows.map((row, index) => (
                  <IndexTable.Row id={String(row.line)} key={row.line} position={index}>
                    <IndexTable.Cell>
                      <Text as="span" tone="subdued">
                        {row.line}
                      </Text>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <Text as="span" fontWeight="medium">
                        {row.title ?? '—'}
                      </Text>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      {row.status === 'variant' ? (
                        <InlineStack gap="100" blockAlign="center">
                          <Badge>{t('products.import.variant')}</Badge>
                          <Text as="span" tone="subdued" variant="bodySm">
                            {`/${row.handle}`}
                          </Text>
                        </InlineStack>
                      ) : row.status === 'created' ? (
                        <InlineStack gap="100" blockAlign="center">
                          <Badge tone="success">{t('products.import.created')}</Badge>
                          <BlockStack gap="50">
                            <Text as="span" tone="subdued" variant="bodySm">
                              {row.redirectFrom
                                ? `/${row.handle} · ${row.redirectFrom} now points here`
                                : `/${row.handle}`}
                            </Text>
                            {/**
                              * A product whose photograph did not come across
                              * (**B47-002**). Said out loud rather than left
                              * for the merchant to notice on the storefront —
                              * the row imported, and the picture did not.
                              */}
                            {row.imageError ? (
                              <Text as="span" tone="caution" variant="bodySm">
                                {`${t('products.import.image.failed')} — ${row.imageError}`}
                              </Text>
                            ) : null}
                            {/**
                              * A custom field value the definition refused. The
                              * product imported without it — a metafield is
                              * information ABOUT a product rather than the
                              * product — and the cell is named so the merchant
                              * knows which one to fix.
                              */}
                            {row.metafieldErrors.map((message) => (
                              <Text key={message} as="span" tone="caution" variant="bodySm">
                                {message}
                              </Text>
                            ))}
                          </BlockStack>
                        </InlineStack>
                      ) : (
                        <BlockStack gap="50">
                          <InlineStack gap="100" blockAlign="center">
                            <Badge tone="critical">{t('products.import.refused')}</Badge>
                          </InlineStack>
                          {row.errors.map((rowError) => (
                            <Text
                              key={`${rowError.column}-${rowError.message}`}
                              as="span"
                              tone="subdued"
                              variant="bodySm"
                            >
                              {`${rowError.column} ${rowError.message}`}
                            </Text>
                          ))}
                        </BlockStack>
                      )}
                    </IndexTable.Cell>
                  </IndexTable.Row>
                ))}
              </IndexTable>
            </Card>

            {report.created > 0 ? (
              <Box>
                <Button onClick={() => router.push(`/store/${handle}/products`)}>
                  {t('products.import.view')}
                </Button>
              </Box>
            ) : null}
          </BlockStack>
        ) : null}
      </BlockStack>
    </Page>
  );
}
