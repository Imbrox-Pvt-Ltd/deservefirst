'use client';

/**
 * Web · components/RedirectList.tsx
 * Where old links lead.
 *
 * The rules have been applied on every storefront request since the storefront
 * was built, and the platform has been writing them on a handle change since
 * Batch 10 — with nothing anywhere in the admin that could show one. A merchant
 * who renamed a page got a redirect they could neither see nor undo, which is a
 * worse kind of invisible than not having the feature.
 *
 * So the column that matters most is not the source or the target: it is who
 * made the rule. "Automatic" answers "why does this exist, I never set it up",
 * which is the first question this screen is asked, and it is the difference
 * between the platform looking helpful and looking haunted.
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
import { useState, useTransition } from 'react';

import { createRedirect, deleteRedirect, importRedirects } from '../app/actions/redirects';
import type { RedirectImportReportDto } from '../lib/types';

export interface RedirectDto {
  readonly id: string;
  readonly path: string;
  readonly target: string;
  readonly createdBySystem: boolean;
  readonly createdAt: string | null;
}

/** A rule whose target no longer resolves, and why (**B41-003**). */
export interface StaleRedirectDto {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  /** A catalogue key, not a sentence — the column translates (**B74-002**). */
  readonly reason: string;
}

export interface RedirectListProps {
  readonly handle: string;
  readonly redirects: readonly RedirectDto[];
  /**
   * The rules that no longer lead anywhere.
   *
   * **B41-003 / B40-006.** The gap was filed as write-time validation, which
   * Batch 41 measured and found could never fire: a redirect is written on a
   * rename, so its target resolves by construction. It breaks LATER, when the
   * target is drafted or deleted — as the demo store's own
   * `/products/paper-notebook` did. A visitor gets a 301 into a 404, which is
   * worse than a plain 404 because the platform confirmed the address existed
   * before losing them.
   *
   * Reported per row rather than repaired. A target drafted for the afternoon
   * is not a rule to delete, and only the merchant knows which case this is.
   */
  readonly stale?: readonly StaleRedirectDto[];
}

export function RedirectList({ handle, redirects, stale = [] }: RedirectListProps) {
  const t = useTranslate();

  /**
   * A refusal in the merchant's own language (§4.9.4 / §9.24, **B74-002**).
   *
   * This screen printed `result.error` — the API's English `detail`, written
   * for a log — inside a Banner whose own chrome Batch 74 had just translated.
   * `reason` is a catalogue key and its params are data the merchant typed, so
   * `t()` renders the whole sentence. `error` remains the fallback for a
   * refusal that has not been migrated: showing yesterday's English beats
   * showing nothing.
   */
  const explain = (result: {
    reason?: string;
    params?: Readonly<Record<string, string | number>>;
    error?: string;
  }) => (result.reason ? t(result.reason, result.params ?? {}) : (result.error ?? t('redirect.failed')));

  const brokenById = new Map(stale.map((entry) => [entry.id, entry.reason]));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [map, setMap] = useState('');
  const [mapReport, setMapReport] = useState<RedirectImportReportDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const create = () =>
    startTransition(async () => {
      setError(null);
      const result = await createRedirect(handle, { from, to });
      if (!result.ok) {
        setError(explain(result));
        return;
      }
      setFrom('');
      setTo('');
    });

  const remove = (id: string) =>
    startTransition(async () => {
      setError(null);
      const result = await deleteRedirect(handle, id);
      if (!result.ok) setError(explain(result));
    });

  /**
   * A whole map at once (**B17-009**).
   *
   * The form above takes one rule. A store being moved arrives with hundreds of
   * old addresses — collection pages, blog posts, campaign links — and typing
   * them one at a time is not a migration path, it is an afternoon. The catalog
   * import covers the products; this covers everything else.
   */
  const importMap = () =>
    startTransition(async () => {
      setError(null);
      setMapReport(null);
      const result = await importRedirects(handle, map);
      if (!result.ok || !result.data) {
        setError(explain(result));
        return;
      }
      setMapReport(result.data);
      // Cleared only on a clean run: rules that were refused are still in the
      // box for the merchant to fix, which is the whole point of the report.
      if (result.data.refused === 0) setMap('');
    });

  const automatic = redirects.filter((redirect) => redirect.createdBySystem).length;

  return (
    <Page
      title="URL redirects"
      subtitle="Addresses that no longer exist, and where a visitor goes instead"
    >
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" onDismiss={() => setError(null)}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        <Card>
          <BlockStack gap="300">
            <BlockStack gap="100">
              <Text as="h2" variant="headingMd">
                Add a redirect
              </Text>
              <Text as="p" tone="subdued" variant="bodySm">
                Both are paths on this store, starting with a slash — a redirect can only send
                someone somewhere else on your own storefront.
              </Text>
            </BlockStack>

            <InlineStack gap="200" blockAlign="end">
              <Box width="100%">
                <TextField
                  label="Redirect from"
                  autoComplete="off"
                  placeholder="/pages/summer-sale"
                  value={from}
                  disabled={pending}
                  onChange={setFrom}
                />
              </Box>
              <Box width="100%">
                <TextField
                  label="Redirect to"
                  autoComplete="off"
                  placeholder="/collections/sale"
                  value={to}
                  disabled={pending}
                  onChange={setTo}
                />
              </Box>
              <Button
                variant="primary"
                loading={pending}
                disabled={from.trim() === '' || to.trim() === ''}
                onClick={create}
              >
                Add redirect
              </Button>
            </InlineStack>
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <BlockStack gap="100">
              <Text as="h2" variant="headingMd">
                Import a redirect map
              </Text>
              <Text as="p" tone="subdued" variant="bodySm">
                Moving from another store? Paste a CSV of old and new paths — one rule per line,
                with a <code>from</code> and a <code>to</code> column. Bad rules are refused and
                named; the rest are saved.
              </Text>
            </BlockStack>

            <TextField
              label="Redirect map"
              autoComplete="off"
              value={map}
              disabled={pending}
              onChange={setMap}
              multiline={5}
              /**
               * The examples avoid `/blogs/…` on purpose.
               *
               * That is a real storefront path and a perfectly good example,
               * and `canonical-content-urls` flags it anywhere in `apps/web`
               * outside the storefront folder — because `blogs` is an ADMIN
               * segment that moved to `content/articles`, and the rule cannot
               * tell an illustration from a link. It is right not to try: a
               * guard that parsed context to decide would be a guard nobody
               * trusts. Changing the sample text is the cheap side of that
               * trade, and this is the fourth time a rule has matched prose in
               * this repository — every time, the text moved, not the rule.
               */
              placeholder={'from,to\n/old-summer-sale,/collections/sale\n/shop/2019/linen-care,/collections/linen'}
            />

            <InlineStack gap="200">
              <Button loading={pending} disabled={map.trim() === ''} onClick={importMap}>
                Import map
              </Button>
            </InlineStack>

            {mapReport ? (
              <Banner tone={mapReport.refused > 0 ? 'warning' : 'success'}>
                <BlockStack gap="100">
                  <Text as="p">
                    {`${mapReport.created} saved · ${mapReport.refused} refused`}
                  </Text>
                  {mapReport.rows
                    .filter((row) => row.status === 'refused')
                    .map((row) => (
                      <Text key={row.line} as="p" tone="subdued" variant="bodySm">
                        {`Line ${row.line} — ${row.from || '(blank)'}: `}
                        {row.reason ? t(row.reason, row.params ?? {}) : t('redirect.failed')}
                      </Text>
                    ))}
                </BlockStack>
              </Banner>
            ) : null}
          </BlockStack>
        </Card>

        {redirects.length === 0 ? (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                No redirects yet
              </Text>
              <Text as="p" tone="subdued">
                Rename a page and one appears here automatically, so the old address keeps
                working. Add your own for links you printed, shared or advertised before the
                page existed.
              </Text>
            </BlockStack>
          </Card>
        ) : (
          <BlockStack gap="200">
            {stale.length > 0 ? (
              /**
               * Above the table, because a merchant who has not scrolled has
               * not seen the badges — and the point of this report is that
               * nobody was looking.
               */
              <Banner tone="warning" title="Some redirects lead nowhere">
                <Text as="p">
                  {stale.length === 1
                    ? 'One rule points at something that is no longer published. Anyone following that old link gets a redirect into a missing page.'
                    : `${stale.length} rules point at something that is no longer published. Anyone following those old links gets a redirect into a missing page.`}
                </Text>
              </Banner>
            ) : null}

            {automatic > 0 ? (
              <Text as="p" tone="subdued" variant="bodySm">
                {automatic === 1
                  ? '1 of these was created for you when something was renamed.'
                  : `${automatic} of these were created for you when something was renamed.`}
              </Text>
            ) : null}

            <Card padding="0">
              <IndexTable
                resourceName={{ singular: 'redirect', plural: 'redirects' }}
                itemCount={redirects.length}
                headings={[
                  { title: 'From' },
                  { title: 'To' },
                  { title: 'Created' },
                  { title: '' },
                ]}
              >
                {redirects.map((redirect, index) => (
                  <IndexTable.Row id={redirect.id} key={redirect.id} position={index}>
                    <IndexTable.Cell>
                      <Text as="span" fontWeight="medium">
                        {redirect.path}
                      </Text>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <BlockStack gap="50">
                        <Text as="span" tone="subdued">
                          {redirect.target}
                        </Text>
                        {/**
                          * Under the target, not in a column of its own.
                          *
                          * The finding is ABOUT this value — the reason it is
                          * worth reading is that this is where a visitor ends
                          * up — and a separate column would make an empty cell
                          * on every healthy row to carry a rare one.
                          */}
                        {brokenById.has(redirect.id) ? (
                          <InlineStack gap="100" blockAlign="center">
                            <Badge tone="warning">Target missing</Badge>
                            <Text as="span" tone="subdued" variant="bodySm">
                              {t(brokenById.get(redirect.id) as string)}
                            </Text>
                          </InlineStack>
                        ) : null}
                      </BlockStack>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      {/**
                        * The answer to "I never set this up".
                        */}
                      {redirect.createdBySystem ? (
                        <Badge tone="info">Automatic</Badge>
                      ) : (
                        <Badge>Added by you</Badge>
                      )}
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      {/**
                        * Quiet, not filled red.
                        *
                        * A row action repeated down the table is not the
                        * screen's main act — a column of solid red buttons
                        * reads as a warning about the LIST rather than as the
                        * one thing you can do to a row. The word and the colour
                        * carry the meaning; the button gets out of the way.
                        */}
                      <Button
                        size="slim"
                        variant="tertiary"
                        disabled={pending}
                        onClick={() => remove(redirect.id)}
                      >
                        <Text as="span" tone="critical" variant="bodySm">
                          Delete
                        </Text>
                      </Button>
                    </IndexTable.Cell>
                  </IndexTable.Row>
                ))}
              </IndexTable>
            </Card>
          </BlockStack>
        )}
      </BlockStack>
    </Page>
  );
}
