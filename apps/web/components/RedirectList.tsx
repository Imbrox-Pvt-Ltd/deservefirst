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
} from '@deservefirst/ui';
import { useState, useTransition } from 'react';

import { createRedirect, deleteRedirect } from '../app/actions/redirects';

export interface RedirectDto {
  readonly id: string;
  readonly path: string;
  readonly target: string;
  readonly createdBySystem: boolean;
  readonly createdAt: string | null;
}

export interface RedirectListProps {
  readonly handle: string;
  readonly redirects: readonly RedirectDto[];
}

export function RedirectList({ handle, redirects }: RedirectListProps) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const create = () =>
    startTransition(async () => {
      setError(null);
      const result = await createRedirect(handle, { from, to });
      if (!result.ok) {
        setError(result.error ?? 'That redirect could not be saved.');
        return;
      }
      setFrom('');
      setTo('');
    });

  const remove = (id: string) =>
    startTransition(async () => {
      setError(null);
      const result = await deleteRedirect(handle, id);
      if (!result.ok) setError(result.error ?? 'That redirect could not be removed.');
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
                      <Text as="span" tone="subdued">
                        {redirect.target}
                      </Text>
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
