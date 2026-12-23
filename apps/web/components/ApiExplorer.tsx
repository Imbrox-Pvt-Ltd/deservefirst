'use client';

/**
 * Web · components/ApiExplorer.tsx
 * Reading the API and trying it, in the same place (§26.2).
 *
 * GraphiQL's actual value is not the editor — it is that the schema you are
 * reading and the endpoint you are calling cannot disagree. So this reads the
 * SAME generated document `platform docs:api` writes and CI checks, rather than
 * a description maintained beside it. An explorer that documents a different
 * API from the one it calls is worse than no explorer.
 *
 * Requests go through a server action carrying the operator's own session, so
 * "try it" means what it says: the same authorisation, the same tenant guard,
 * the same refusals. A console that bypassed those would teach people an API
 * that does not exist.
 * Layer: web.
 */

import { useMemo, useState, useTransition } from 'react';

import { Badge, Banner, BlockStack, Box, Button, Card, InlineStack, Page, Select, Text, TextField, useTranslate } from '@deservefirst/ui';

import { sendApiRequest, type ExplorerResponse } from '../app/actions/explorer';

export interface ApiOperation {
  readonly method: string;
  readonly path: string;
  readonly summary: string;
  readonly permission: string | null;
  readonly tag: string;
}

export function ApiExplorer({ operations }: { operations: readonly ApiOperation[] }) {
  const t = useTranslate();
  const [pending, startTransition] = useTransition();
  const [tag, setTag] = useState('all');
  const [selected, setSelected] = useState<ApiOperation | null>(null);
  const [path, setPath] = useState('');
  const [body, setBody] = useState('');
  const [result, setResult] = useState<ExplorerResponse | null>(null);

  const tags = useMemo(
    () => ['all', ...[...new Set(operations.map((operation) => operation.tag))].sort()],
    [operations],
  );

  const shown = useMemo(
    () => operations.filter((operation) => tag === 'all' || operation.tag === tag),
    [operations, tag],
  );

  const choose = (operation: ApiOperation) => {
    setSelected(operation);
    setPath(operation.path);
    setResult(null);
    // A body only where one is meaningful. Prefilling `{}` on a GET invites
    // somebody to fill it in and wonder why nothing happened.
    setBody(operation.method === 'GET' || operation.method === 'DELETE' ? '' : '{\n  \n}');
  };

  const send = () =>
    startTransition(async () => {
      const response = await sendApiRequest({
        method: selected?.method ?? 'GET',
        path,
        body: body.trim() ? body : null,
      }).catch((): ExplorerResponse => ({ status: 0, body: '', refused: { message: 'error.unreachable' } }));
      setResult(response);
    });

  return (
    <Page title={t('page.apiExplorer')}>
      <BlockStack gap="400">
        <Banner tone="info" title={t('banner.explorer.realApi')}>
          <Text as="p">
            {t('explorer.warning')}
          </Text>
        </Banner>

        <Card>
          <BlockStack gap="300">
            <Select
              label={t('explorer.field.area')}
              value={tag}
              onChange={setTag}
              options={tags.map((entry) => ({ value: entry, label: entry === 'all' ? t('explorer.area.all') : entry }))}
            />

            <BlockStack gap="100">
              <ul className="df-oprows df-oprows--close" aria-label={t('explorer.field.area')}>
                {shown.slice(0, 60).map((operation) => (
                  <li key={`${operation.method} ${operation.path}`} className="df-oprow">
                    <div>
                      <Button variant="tertiary" onClick={() => choose(operation)}>
                        {operation.method} {operation.path}
                      </Button>
                    </div>
                    {operation.permission ? (
                      <div>
                        <Badge>{operation.permission}</Badge>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
              {shown.length > 60 ? (
                <Text as="p" tone="subdued" variant="bodySm">
                  {t('explorer.truncated', { shown: 60, total: shown.length })}
                </Text>
              ) : null}
            </BlockStack>
          </BlockStack>
        </Card>

        {selected ? (
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                {selected.method} {selected.path}
              </Text>
              <Text as="p" tone="subdued">
                {selected.summary}
              </Text>
              {selected.permission ? (
                <Text as="p" tone="subdued" variant="bodySm">
                  {t('explorer.needs', { permission: selected.permission })}
                </Text>
              ) : null}

              <TextField
                label={t('explorer.field.path')}
                value={path}
                onChange={setPath}
                autoComplete="off"
                helpText={t('explorer.field.path.help')}
              />

              {selected.method !== 'GET' && selected.method !== 'DELETE' ? (
                <TextField
                  label={t('explorer.field.body')}
                  value={body}
                  onChange={setBody}
                  autoComplete="off"
                  multiline={6}
                />
              ) : null}

              <InlineStack>
                <Button variant="primary" disabled={pending || path.includes('{')} onClick={send}>
                  {t('explorer.send')}
                </Button>
              </InlineStack>

              {path.includes('{') ? (
                <Text as="p" tone="subdued" variant="bodySm">
                  {t('explorer.placeholder')}
                </Text>
              ) : null}

              {result ? (
                <BlockStack gap="200">
                  <InlineStack gap="200" blockAlign="center">
                    <Text as="span" fontWeight="medium">
                      {t('explorer.response')}
                    </Text>
                    <Badge
                      tone={
                        result.status >= 500
                          ? 'critical'
                          : result.refused || result.status >= 400
                            ? 'attention'
                            : 'success'
                      }
                    >
                      {String(result.status)}
                    </Badge>
                  </InlineStack>
                  <Box background="surfaceSecondary" padding="300" borderRadius="200">
                    <Text as="p" variant="bodySm" breakWord>
                      {result.refused ? (
                        t(result.refused.message, result.refused.messageValues)
                      ) : (
                        <code>{result.body}</code>
                      )}
                    </Text>
                  </Box>
                </BlockStack>
              ) : null}
            </BlockStack>
          </Card>
        ) : null}
      </BlockStack>
    </Page>
  );
}
