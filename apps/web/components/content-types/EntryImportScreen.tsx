'use client';

/**
 * Web · components/content-types/EntryImportScreen.tsx
 * Entries from a file: what it would do, then doing it, then undoing it.
 *
 * Nothing is written until somebody has seen the preview and confirmed it. The
 * work goes on without this screen, so it may be left and come back to: what
 * is shown is asked of the server, and never kept here alone.
 * Layer: web.
 */

import { useEffect, useRef, useState } from 'react';

import { ENTRY_IMPORT_LIMITS, formatStoreTime, type EntryImportDto } from '@deservefirst/contracts';
import { Badge, Banner, BlockStack, Button, Card, InlineStack, Modal, Page, Text, useTranslate } from '@deservefirst/ui';

import {
  cancelImport, confirmImport, exportColumns, readImport, recentImports, startImport, undoImport,
} from '../../app/actions/entry-imports';
import { fitsInAction } from '../../lib/action-limit';
import type { ContentResult, StoreClock } from '../../lib/content-admin';
import { attempt } from '../../lib/content-attempt';
import { saveCsv } from '../../lib/save-csv';
import { useRefusalText, type Refusal } from '../content/SaveFrame';
import { contentWasEdited } from '../content/use-fresh-list';

const ASK_AGAIN_MS = 1000;

/** One somebody still has to look at: at work, or waiting to be confirmed. */
const isOpen = (one: EntryImportDto): boolean => one.busy || one.state === 'preview';

export function EntryImportScreen({ handle, type, imports, clock }: {
  readonly handle: string;
  readonly type: { readonly id: string; readonly name: string; readonly key: string };
  /** The newest first. */
  readonly imports: readonly EntryImportDto[];
  readonly clock: StoreClock;
}) {
  const t = useTranslate();
  const words = useRefusalText();
  const picker = useRef<HTMLInputElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const acted = useRef(false);
  const [current, setCurrent] = useState<EntryImportDto | null>(() => imports.find(isOpen) ?? null);
  const [history, setHistory] = useState(imports);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [pending, setPending] = useState(false);
  const [undoing, setUndoing] = useState<EntryImportDto | null>(null);

  const ask = async (run: () => Promise<ContentResult<EntryImportDto>>) => {
    acted.current = true;
    setPending(true);
    setRefusal(null);
    const answer = await attempt(run);
    setPending(false);
    if (answer.ok && answer.data) setCurrent(answer.data);
    else setRefusal(answer);
  };

  const { id, busy } = current ?? {};
  useEffect(() => {
    if (!id) return undefined;
    let left = false;
    if (!busy) {
      contentWasEdited();
      void attempt(() => recentImports(type.id)).then((result) => {
        if (!left && result.data) setHistory(result.data);
      });
      return () => { left = true; };
    }
    const timer = setInterval(() => {
      // An answer that does not come is asked for again: the work goes on without it.
      void attempt(() => readImport(id)).then((result) => {
        if (!left && result.data) setCurrent(result.data);
      });
    }, ASK_AGAIN_MS);
    return () => {
      left = true;
      clearInterval(timer);
    };
  }, [id, busy, type.id]);

  // The button that was pressed goes away as the work begins or ends. Whoever
  // uses the keyboard goes on from the result, not from the top of the page.
  useEffect(() => {
    if (acted.current && document.activeElement === document.body) result.current?.focus({ preventScroll: true });
  }, [current, history, undoing]);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    const csv = await file.text();
    if (!fitsInAction(csv)) {
      setRefusal({ reason: 'import.tooLarge' });
      return;
    }
    await ask(() => startImport(type.id, csv, file.name));
  };
  const columns = async () => {
    const answer = await attempt(() => exportColumns(type.id));
    if (answer.data) saveCsv(answer.data.csv, type.key);
    else setRefusal(answer);
  };

  return (
    <Page
      title={t('entryImport.title', { type: type.name })}
      backAction={{ url: `/store/${handle}/content/metaobjects/${type.id}/entries` }}
    >
      <BlockStack gap="400">
        {refusal ? (
          <Banner tone="critical" onDismiss={() => setRefusal(null)}>
            <Text as="p">{words(refusal)}</Text>
          </Banner>
        ) : null}

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingSm">{t('entryImport.file')}</Text>
            <Text as="p">{t('entryImport.help')}</Text>
            <Text as="p" tone="subdued" variant="bodySm">
              {t('entryImport.limits', { rows: ENTRY_IMPORT_LIMITS.rows.toLocaleString(clock.locale) })}
            </Text>
            <input
              ref={picker}
              type="file"
              accept=".csv,text/csv"
              aria-label={t('entryImport.choose')}
              style={{ display: 'none' }}
              onChange={(event) => {
                void choose(event.target.files?.[0]);
                // The same file again, once it was corrected.
                event.target.value = '';
              }}
            />
            <InlineStack gap="200">
              <Button variant="primary" loading={pending} disabled={current?.busy === true} onClick={() => picker.current?.click()}>
                {t('entryImport.choose')}
              </Button>
              <Button onClick={() => void columns()}>{t('entryImport.columns')}</Button>
            </InlineStack>
          </BlockStack>
        </Card>

        {/* Said aloud as it changes: the work may take a minute, and nothing else on the screen moves. */}
        <div ref={result} tabIndex={-1} aria-live="polite">
          {current ? (
            <Current
              shown={current}
              pending={pending}
              onConfirm={() => void ask(() => confirmImport(current.id, current.version))}
              onCancel={() => void ask(() => cancelImport(current.id))}
            />
          ) : null}
        </div>

        {history.length > 0 ? (
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingSm">{t('entryImport.history')}</Text>
              {history.map((one) => (
                <div key={one.id} data-import={one.state}>
                  <BlockStack gap="100">
                    <InlineStack gap="200" blockAlign="center">
                      <span style={{ overflowWrap: 'anywhere' }}><Text as="span" fontWeight="medium">{one.fileName}</Text></span>
                      <StateBadge shown={one.id === current?.id ? current : one} />
                    </InlineStack>
                    <Text as="p" tone="subdued" variant="bodySm">
                      {formatStoreTime(one.createdAt, { ...clock, withTime: true })}
                      {one.userName ? ` · ${one.userName}` : ''}
                    </Text>
                    <Text as="p" tone="subdued" variant="bodySm">
                      {t('entryImport.counts', { created: one.createdRows, updated: one.updatedRows, failed: one.failedRows })}
                    </Text>
                    {one.canUndo ? (
                      <div>
                        <Button
                          size="slim"
                          disabled={current?.busy === true}
                          accessibilityLabel={t('entryImport.undo.named', { file: one.fileName })}
                          onClick={() => setUndoing(one)}
                        >
                          {t('entryImport.undo')}
                        </Button>
                      </div>
                    ) : null}
                  </BlockStack>
                </div>
              ))}
            </BlockStack>
          </Card>
        ) : null}
      </BlockStack>

      <Modal
        open={undoing !== null}
        destructive
        title={t('entryImport.undo.title')}
        onClose={() => setUndoing(null)}
        primaryAction={{
          content: t('entryImport.undo'),
          loading: pending,
          onAction: () => {
            const chosen = undoing;
            // Whatever is answered is said on the screen, which the dialog would hide.
            if (chosen) void ask(() => undoImport(chosen.id)).then(() => setUndoing(null));
          },
        }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setUndoing(null) }}
      >
        <Text as="p">
          {t('entryImport.undo.body', { created: undoing?.createdRows ?? 0, updated: undoing?.updatedRows ?? 0 })}
        </Text>
      </Modal>
    </Page>
  );
}

function StateBadge({ shown }: { readonly shown: EntryImportDto }) {
  const t = useTranslate();
  const tone = shown.state === 'done' ? 'success' : shown.state === 'failed' ? 'critical' : 'info';
  return <Badge tone={tone}>{t(`entryImport.state.${shown.checking ? 'checking' : shown.state}`)}</Badge>;
}

function Current({ shown, pending, onConfirm, onCancel }: {
  readonly shown: EntryImportDto;
  readonly pending: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}) {
  const t = useTranslate();
  const { state, checking, busy } = shown;
  const waits = state === 'preview' && !checking;
  const willWrite = shown.createdRows + shown.updatedRows;
  const seen = willWrite + shown.unchangedRows + shown.failedRows;
  const line = (key: string, count: number) => (count > 0 ? <Text as="p">{t(key, { count })}</Text> : null);

  return (
    <Card>
      <BlockStack gap="300">
        <InlineStack gap="200" blockAlign="center">
          <span style={{ overflowWrap: 'anywhere' }}><Text as="h2" variant="headingSm">{shown.fileName}</Text></span>
          <StateBadge shown={shown} />
        </InlineStack>

        {checking ? <Text as="p">{t('entryImport.checking')}</Text> : null}
        {state === 'running' || state === 'queued' ? (
          <Text as="p">{t('entryImport.progress', { done: seen, total: shown.totalRows })}</Text>
        ) : null}
        {!checking && state !== 'failed' && !(busy && state !== 'cancelled') ? (
          <BlockStack gap="100">
            {line(waits ? 'entryImport.willCreate' : 'entryImport.created', shown.createdRows)}
            {line(waits ? 'entryImport.willUpdate' : 'entryImport.updated', shown.updatedRows)}
            {line('entryImport.unchanged', shown.unchangedRows)}
            {line('entryImport.failed', shown.failedRows)}
            {line('entryImport.heldAsDrafts', shown.heldAsDrafts)}
          </BlockStack>
        ) : null}
        {shown.ignoredColumns.length > 0 ? (
          <Banner tone="info" title={t('entryImport.ignored')}>
            <Text as="p">{shown.ignoredColumns.join(', ')}</Text>
          </Banner>
        ) : null}

        {waits && willWrite === 0 ? <Text as="p">{t('entryImport.nothing')}</Text> : null}
        {waits || state === 'running' || state === 'queued' || checking ? (
          <InlineStack gap="200">
            {waits && willWrite > 0 ? (
              <Button variant="primary" loading={pending} onClick={onConfirm}>{t('entryImport.confirm', { count: willWrite })}</Button>
            ) : null}
            <Button disabled={pending} onClick={onCancel}>{t(waits ? 'cms.cancel' : 'entryImport.stop')}</Button>
          </InlineStack>
        ) : null}

        <Problems shown={shown} />
      </BlockStack>
    </Card>
  );
}

function Problems({ shown }: { readonly shown: EntryImportDto }) {
  const t = useTranslate();
  if (shown.problems.length === 0) return null;
  const rows = new Set(shown.problems.map(({ row }) => row)).size;
  return (
    <BlockStack gap="200">
      <Text as="h3" variant="headingSm">{t('entryImport.problems')}</Text>
      <ul style={{ margin: 0, paddingInlineStart: 20, maxHeight: 320, overflowY: 'auto', overflowWrap: 'anywhere' }} tabIndex={0} aria-label={t('entryImport.problems')}>
        {shown.problems.map((problem, at) => (
          <li key={at}>
            <Text as="span" variant="bodySm">
              {[
                t('entryImport.row', { row: problem.row }),
                ...(problem.column === null ? [] : [problem.column]),
                sentence(t, problem),
              ].join(' · ')}
            </Text>
          </li>
        ))}
      </ul>
      {shown.failedRows > rows ? (
        <Text as="p" tone="subdued" variant="bodySm">{t('entryImport.problems.more', { count: shown.failedRows - rows })}</Text>
      ) : null}
    </BlockStack>
  );
}

/** By its key. One without a sentence here still says something, in the API's own words. */
function sentence(t: ReturnType<typeof useTranslate>, { reason, detail, params }: EntryImportDto['problems'][number]): string {
  const said = t(reason, params);
  return said === reason ? detail : said;
}
