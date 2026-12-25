'use client';

/**
 * Web · components/AppLogs.tsx
 * What an app actually called, one row per request.
 *
 * The platform has logged every app request since the module was built and the
 * only thing reading it was the API-health summary — fifty rows, no filter, no
 * way to answer "show me the 500s". The URL this renders at has been contracted
 * since the reference map was written and had no route behind it.
 *
 * The type filter lists every type, including the ones this platform cannot
 * produce yet, each with its count. That is deliberate: a filter that hides its
 * empty options makes an author think the platform stopped recording a kind of
 * call, when in truth none happened — and the ones that are not emitted at all
 * say so rather than looking like a quiet day.
 * Layer: web.
 */

import { Badge, BlockStack, Card, IndexTable, InlineStack, Page, Select, Text, useTranslate } from '@deservefirst/ui';
import { useRouter } from 'next/navigation';

export interface AppLogEntryDto {
  readonly id: string;
  readonly type: string;
  readonly method: string;
  readonly path: string;
  readonly status: number;
  readonly durationMs: number;
  readonly apiVersion: string;
  readonly deprecation: string | null;
  readonly storeId: string;
  readonly at: string;
}

export interface AppLogsDto {
  readonly appName: string;
  readonly days: number;
  readonly total: number;
  readonly counts: Record<string, number>;
  readonly types: readonly string[];
  readonly entries: readonly AppLogEntryDto[];
}

/** The types this platform can actually produce today. The rest await features. */
const EMITTED = new Set(['rest_request', 'graphql_request']);

const LABELS: Record<string, string> = {
  webhook: 'Webhook',
  function: 'Function',
  app_event: 'App event',
  billing_event: 'Billing event',
  graphql_request: 'GraphQL request',
  rest_request: 'REST request',
  ui_extension_error: 'UI extension error',
  assistant_event: 'Assistant event',
};

const OUTCOMES = [
  { labelKey: 'app.logs.outcome.any', value: '' },
  { labelKey: 'app.logs.outcome.ok', value: 'ok' },
  { labelKey: 'app.logs.outcome.clientError', value: 'client_error' },
  { labelKey: 'app.logs.outcome.serverError', value: 'server_error' },
];

export interface AppLogsProps {
  readonly orgId: string;
  readonly appId: string;
  readonly logs: AppLogsDto;
  readonly type: string;
  readonly outcome: string;
  readonly backUrl: string;
}

export function AppLogs({ orgId, appId, logs, type, outcome, backUrl }: AppLogsProps) {
  const t = useTranslate();
  const router = useRouter();

  /** Every narrowing lives in the URL, so a filtered log can be linked to. */
  const go = (next: { type?: string; outcome?: string; days?: string }) => {
    const params = new URLSearchParams();
    const chosenType = next.type ?? type;
    const chosenOutcome = next.outcome ?? outcome;
    if (chosenType) params.set('type', chosenType);
    if (chosenOutcome) params.set('outcome', chosenOutcome);
    if (next.days) params.set('days', next.days);
    const query = params.toString();
    router.push(`/dashboard/${orgId}/apps/${appId}/logs${query ? `?${query}` : ''}`);
  };

  const typeOptions = [
    { label: t('app.logs.types.all', { count: logs.total }), value: '' },
    ...logs.types.map((entry) => ({
      value: entry,
      label: EMITTED.has(entry)
        ? `${LABELS[entry] ?? entry} (${logs.counts[entry] ?? 0})`
        : // Said outright rather than shown as a zero somebody has to interpret.
          `${LABELS[entry] ?? entry} — not produced yet`,
    })),
  ];

  const toneFor = (status: number) =>
    status >= 500 ? 'critical' : status >= 400 ? 'warning' : 'success';

  return (
    <Page
      title={t('error.page.appLogs')}
      subtitle={t('page.app.logs.sub', { name: logs.appName, days: logs.days })}
      backAction={{ content: logs.appName, url: backUrl }}
      fullWidth
    >
      <BlockStack gap="400">
        <InlineStack gap="200" blockAlign="center" align="space-between">
          <InlineStack gap="200" blockAlign="center">
            <Select
              label={t('app.logs.filter.type')}
              labelHidden
              size="slim"
              options={typeOptions}
              value={type}
              onChange={(value: string) => go({ type: value })}
            />
            <Select
              label={t('app.logs.filter.outcome')}
              labelHidden
              size="slim"
              options={OUTCOMES.map((entry) => ({ label: t(entry.labelKey), value: entry.value }))}
              value={outcome}
              onChange={(value: string) => go({ outcome: value })}
            />
          </InlineStack>
          <Text as="p" tone="subdued" variant="bodySm">
            {logs.entries.length === logs.total
              ? `${logs.total} ${logs.total === 1 ? 'call' : 'calls'}`
              : `${logs.entries.length} of ${logs.total} calls`}
          </Text>
        </InlineStack>

        {logs.entries.length === 0 ? (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                {logs.total === 0 ? 'No calls in this window' : 'Nothing matches that filter'}
              </Text>
              <Text as="p" tone="subdued">
                {logs.total === 0
                  ? // The difference between "quiet" and "broken" is worth saying:
                    // an app that has never been installed cannot call anything.
                    'This app has not called the API in the last ' +
                      `${logs.days} days. Calls appear here once a store installs it and it ` +
                      'starts using its access token.'
                  : 'The other filters may have what you are looking for.'}
              </Text>
            </BlockStack>
          </Card>
        ) : (
          <Card padding="0">
            <IndexTable
              resourceName={{ singular: 'call', plural: 'calls' }}
              itemCount={logs.entries.length}
              headings={[
                { title: t('app.logs.column.when') },
                { title: t('app.logs.column.type') },
                { title: t('app.logs.column.request') },
                { title: t('app.logs.column.status') },
                { title: t('app.logs.column.took') },
                { title: t('app.logs.column.store') },
              ]}
            >
              {logs.entries.map((entry, index) => (
                <IndexTable.Row id={entry.id} key={entry.id} position={index}>
                  <IndexTable.Cell>
                    <Text as="span" tone="subdued" variant="bodySm">
                      {new Date(entry.at).toLocaleString()}
                    </Text>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <Text as="span" variant="bodySm">
                      {LABELS[entry.type] ?? entry.type}
                    </Text>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <BlockStack gap="50">
                      <Text as="span" fontWeight="medium">
                        {entry.method} {entry.path}
                      </Text>
                      {/* A deprecation is the one thing here with a deadline. */}
                      {entry.deprecation ? (
                        <Text as="span" tone="caution" variant="bodyXs">
                          {entry.deprecation}
                        </Text>
                      ) : null}
                    </BlockStack>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <Badge tone={toneFor(entry.status)}>{String(entry.status)}</Badge>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <Text as="span" tone="subdued" variant="bodySm">
                      {entry.durationMs} ms
                    </Text>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <Text as="span" tone="subdued" variant="bodySm">
                      {entry.storeId}
                    </Text>
                  </IndexTable.Cell>
                </IndexTable.Row>
              ))}
            </IndexTable>
          </Card>
        )}
      </BlockStack>
    </Page>
  );
}
