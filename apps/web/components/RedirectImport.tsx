'use client';

/**
 * Web · components/RedirectImport.tsx
 * A file of redirects, in three steps: choose it, review what it would do, import it.
 *
 * The review is the server's own answer, made with the checks the import makes
 * and without writing, so a wrong file is seen before it has changed anything.
 * Layer: web.
 */

import { storefrontPaths } from '@deservefirst/contracts';
import { Banner, BlockStack, Button, InlineStack, Modal, Text, useTranslate } from '@deservefirst/ui';
import { useState } from 'react';

import { importRedirects, type RedirectResult } from '../app/actions/redirects';
import { fitsInAction } from '../lib/action-limit';
import type { RedirectImportReportDto } from '../lib/types';
import { DropArea, UploadButton } from './FileParts';
import { useFormWork } from './platform/use-form-work';

const SAMPLE = [
  'Redirect from,Redirect to',
  `/old-summer-sale,${storefrontPaths.page('summer')}`,
  `/news-2025,${storefrontPaths.page('news')}`,
  '',
].join('\r\n');

export function RedirectImport({
  handle,
  explain,
  onClose,
}: {
  readonly handle: string;
  readonly explain: (result: RedirectResult) => string;
  readonly onClose: () => void;
}) {
  const t = useTranslate();
  const [file, setFile] = useState<{ readonly name: string; readonly csv: string } | null>(null);
  const [review, setReview] = useState<RedirectImportReportDto | null>(null);
  const [done, setDone] = useState<RedirectImportReportDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);

  const choose = async (chosen: File | undefined) => {
    if (!chosen || pending) return;
    setError(null);
    setReview(null);
    setFile(null);
    const csv = await chosen.text().catch(() => null);
    if (csv === null) return setError(t('files.error.unreadable'));
    if (!fitsInAction(csv)) return setError(t('import.tooLarge'));
    setFile({ name: chosen.name, csv });
  };

  const send = (check: boolean) =>
    startTransition(async () => {
      if (!file) return;
      setError(null);
      const result = await importRedirects(handle, file.csv, check);
      if (!result.ok || !result.data) return setError(explain(result));
      (check ? setReview : setDone)(result.data);
    });

  const sample = `data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE)}`;
  const report = done ?? review;
  const nothing = review !== null && review.created + review.updated === 0;

  return (
    <Modal
      open
      title={t(done ? 'redirect.import.finished' : review ? 'redirect.import.review' : 'redirect.import.heading')}
      onClose={onClose}
      secondaryAction={
        done
          ? undefined
          : review
            ? { content: t('redirect.import.back'), disabled: pending, onAction: () => setReview(null) }
            : { content: t('redirect.cancel'), onAction: onClose }
      }
      primaryAction={
        done
          ? { content: t('redirect.import.done'), onAction: onClose }
          : {
              content: t(review ? 'redirect.import.submit' : 'redirect.import.upload'),
              loading: pending,
              disabled: pending || file === null || nothing,
              onAction: () => send(review === null),
            }
      }
    >
      <BlockStack gap="300">
        {error ? (
          <Banner tone="critical">
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}
        {report ? (
          <Report report={report} name={file?.name ?? ''} done={done !== null} />
        ) : (
          <>
            <Text as="p">
              {t('redirect.import.help')}{' '}
              <a href={sample} download="redirects-sample.csv">
                {t('redirect.import.sample')}
              </a>
            </Text>
            <DropArea disabled={pending} onFiles={(files) => void choose(files[0])}>
              <div className="df-dropbox">
                <UploadButton
                  accept=".csv,text/csv"
                  multiple={false}
                  disabled={pending}
                  label={t(file ? 'redirect.import.change' : 'redirect.import.file')}
                  onFiles={(files) => void choose(files[0])}
                />
                <span role="status">
                  <Text as="span" tone={file ? undefined : 'subdued'} variant="bodySm">
                    {file ? file.name : t('redirect.import.drop')}
                  </Text>
                </span>
              </div>
            </DropArea>
          </>
        )}
      </BlockStack>
    </Modal>
  );
}

function Report({
  report,
  name,
  done,
}: {
  readonly report: RedirectImportReportDto;
  readonly name: string;
  readonly done: boolean;
}) {
  const t = useTranslate();
  const refused = report.rows.filter((row) => row.status === 'refused');
  return (
    <>
      <div role="status">
        <BlockStack gap="200">
          <Text as="p">{t(done ? 'redirect.import.finished.body' : 'redirect.import.review.body', { name })}</Text>
          {(['created', 'updated', 'refused'] as const).map((kind) => (
            <InlineStack key={kind} align="space-between">
              <Text as="span">{t(`redirect.import.count.${kind}`)}</Text>
              <Text as="span" fontWeight="medium">
                {String(report[kind])}
              </Text>
            </InlineStack>
          ))}
        </BlockStack>
      </div>
      {refused.length > 0 ? (
        <Banner tone="warning" title={t('redirect.import.refused.title')}>
          <div style={{ maxHeight: 220, overflowY: 'auto', overflowWrap: 'anywhere' }}>
            {refused.map((row) => (
              // Two sentences and never one inside the other, which would fix French's word order.
              <Text key={row.line} as="p" variant="bodySm">
                {t('redirect.import.row', { line: row.line, from: row.from || t('redirect.import.blankPath') })}{' '}
                {row.reason ? t(row.reason, row.params ?? {}) : t('redirect.failed')}
              </Text>
            ))}
          </div>
        </Banner>
      ) : null}
    </>
  );
}
