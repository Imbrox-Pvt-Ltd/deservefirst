'use client';

/**
 * Web · components/PolicySettings.tsx
 * The store's legal pages.
 *
 * All six kinds are always listed, written or not. That is not padding: the set
 * is closed because themes ask for each by name, and a store that has written
 * none still needs to be told which six it is missing. An empty list would read
 * as "this platform has no policies feature" — which is what this screen said
 * before, in a card explaining that modules declare settings schemas.
 *
 * The badge is the whole point of the list view. The storefront leaves an
 * unwritten policy out of the footer entirely rather than linking to a blank
 * page, so "Not written" is the difference between a merchant thinking their
 * refund policy is live and knowing it is not.
 * Layer: web.
 */

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  InlineStack,
  SettingsCard,
  Text,
  TextField,
} from '@deservefirst/ui';
import { useState, useTransition } from 'react';

import { savePolicy } from '../app/actions/policies';

export interface PolicyDto {
  readonly id: string;
  readonly policyType: string;
  readonly title: string;
  readonly handle: string;
  readonly body: string;
  readonly published: boolean;
  readonly purpose: string;
  readonly version: number;
}

export interface PolicySettingsProps {
  readonly handle: string;
  readonly policies: readonly PolicyDto[];
  readonly canManage: boolean;
}

export function PolicySettings({ handle, policies, canManage }: PolicySettingsProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [bodies, setBodies] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const bodyOf = (policy: PolicyDto) => bodies[policy.policyType] ?? policy.body;

  const save = (policy: PolicyDto) =>
    startTransition(async () => {
      setError(null);
      const result = await savePolicy(handle, policy.policyType, { body: bodyOf(policy) });
      if (!result.ok) {
        setError(result.error ?? 'That policy did not save.');
        return;
      }
      setOpen(null);
      setBodies((current) => {
        const next = { ...current };
        delete next[policy.policyType];
        return next;
      });
    });

  return (
    <>
      {error ? (
        <Banner tone="critical" title="That did not save">
          <Text as="p">{error}</Text>
        </Banner>
      ) : null}

      <SettingsCard title="Store policies">
        <BlockStack gap="400">
          <Text as="p" tone="subdued" variant="bodySm">
            Your theme links to these from the footer and at checkout. A policy you have not
            written is left out rather than linked to an empty page.
          </Text>

          {policies.map((policy) => {
            const editing = open === policy.policyType;
            const changed = bodyOf(policy) !== policy.body;

            return (
              <BlockStack key={policy.policyType} gap="200">
                <InlineStack align="space-between" blockAlign="center" gap="300">
                  <BlockStack gap="50">
                    <InlineStack gap="200" blockAlign="center">
                      <Text as="h3" variant="headingSm">
                        {policy.title}
                      </Text>
                      {policy.published ? (
                        <Badge tone="success">On your storefront</Badge>
                      ) : (
                        <Badge>Not written</Badge>
                      )}
                    </InlineStack>
                    <Text as="p" tone="subdued" variant="bodySm">
                      {policy.purpose}
                    </Text>
                    {/* The address a theme and a checkout point at. */}
                    <Text as="p" tone="subdued" variant="bodyXs">
                      /policies/{policy.handle}
                    </Text>
                  </BlockStack>

                  <Button
                    size="slim"
                    disabled={pending}
                    onClick={() => setOpen(editing ? null : policy.policyType)}
                  >
                    {editing ? 'Close' : canManage ? (policy.published ? 'Edit' : 'Write') : 'Read'}
                  </Button>
                </InlineStack>

                {editing ? (
                  <BlockStack gap="200">
                    <TextField
                      label={`${policy.title} text`}
                      labelHidden
                      value={bodyOf(policy)}
                      multiline={10}
                      autoComplete="off"
                      disabled={!canManage || pending}
                      onChange={(value: string) =>
                        setBodies((current) => ({ ...current, [policy.policyType]: value }))
                      }
                      helpText="Plain text or simple HTML. Emptying this removes the link from your storefront."
                    />
                    {canManage ? (
                      <InlineStack gap="200">
                        <Button
                          variant="primary"
                          loading={pending}
                          disabled={!changed}
                          onClick={() => save(policy)}
                        >
                          Save
                        </Button>
                      </InlineStack>
                    ) : (
                      <Text as="p" tone="subdued" variant="bodySm">
                        Your seat can read policies but not change them.
                      </Text>
                    )}
                  </BlockStack>
                ) : null}
              </BlockStack>
            );
          })}
        </BlockStack>
      </SettingsCard>
    </>
  );
}
