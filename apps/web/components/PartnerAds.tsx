'use client';

/**
 * Web · components/PartnerAds.tsx
 * App advertising — asking the platform for a placement, and seeing the answer.
 *
 * Batch 13 shipped an honest empty page here and was right to: there was no ad
 * product, and the temptation — impressions, spend, a pleasing curve — would
 * have been invented numbers an author makes budget decisions on.
 *
 * What has changed is that there is now something real to do, and it is
 * deliberately not a purchase. This platform does not sell placements: there is
 * no auction, no billing, and no merchant-facing directory for a promoted app
 * to appear in. So a campaign is a REQUEST — a partner names the app, the
 * placement and the dates; an operator accepts or declines with a reason.
 *
 * The honesty that Batch 13 established stays, moved to where it belongs: this
 * screen says in words that nothing is being delivered or charged, instead of
 * drawing a chart of zeroes. A zero reads as "no traffic yet"; the sentence
 * reads as "nothing is running", which is the true one.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  InlineStack,
  Page,
  Select,
  Text,
  TextField,
} from '@deservefirst/ui';

import { createCampaign, submitCampaign, withdrawCampaign } from '../app/actions/ads';

export interface AdCampaignDto {
  readonly id: string;
  readonly name: string;
  readonly appId: string;
  readonly placement: string;
  readonly status: 'draft' | 'submitted' | 'accepted' | 'declined' | 'withdrawn';
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  readonly note: string | null;
  readonly decisionReason: string | null;
  readonly decidedAt: string | null;
  /** Whose turn it is, decided by the server rather than re-derived here. */
  readonly awaiting: 'you' | 'the platform' | null;
}

/** The merchant-facing name of each placement the platform offers. */
const PLACEMENT_LABEL: Record<string, string> = {
  'app-directory': 'App directory',
  'app-detail-related': 'Related apps, on an app’s page',
  'partner-newsletter': 'Partner newsletter',
};

const STATUS_TONE: Record<string, 'success' | 'critical' | 'attention' | undefined> = {
  accepted: 'success',
  declined: 'critical',
  submitted: 'attention',
  draft: undefined,
  withdrawn: undefined,
};

export function PartnerAds({
  partnerId,
  campaigns,
  apps,
  placements,
  canManage,
}: {
  readonly partnerId: string;
  readonly campaigns: readonly AdCampaignDto[];
  /** Only this partner's apps — the server decides the set, not this screen. */
  readonly apps: readonly { id: string; name: string }[];
  readonly placements: readonly string[];
  readonly canManage: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [appId, setAppId] = useState(apps[0]?.id ?? '');
  const [placement, setPlacement] = useState(placements[0] ?? '');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const act = (run: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    startTransition(async () => {
      setError(null);
      const result = await run();
      if (!result.ok) {
        setError(result.error ?? 'That did not work.');
        return;
      }
      after?.();
      router.refresh();
    });

  const create = () =>
    act(
      () =>
        createCampaign(partnerId, {
          name,
          appId,
          placement,
          startsOn: startsOn === '' ? null : new Date(startsOn).toISOString(),
          endsOn: endsOn === '' ? null : new Date(endsOn).toISOString(),
          note: note === '' ? null : note,
        }),
      () => {
        setName('');
        setStartsOn('');
        setEndsOn('');
        setNote('');
      },
    );

  return (
    <Page title="App ads" subtitle="Ask the platform to promote one of your apps">
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title="That did not work" onDismiss={() => setError(null)}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        <Card>
          <Box padding="400">
            <BlockStack gap="200">
              <Text as="h2" variant="headingSm">How this works today</Text>
              <Text as="p" tone="subdued">
                {/*
                  * The Batch 13 honesty, kept and made specific. Saying what is
                  * absent beside a working form is what stops the form implying
                  * a marketplace that does not exist.
                  */}
                Placements are not sold or charged for yet, and nothing is being delivered — there
                are no impressions or spend to show you, and this page will not invent any. A
                request tells the platform what you want; somebody answers it here.
              </Text>
            </BlockStack>
          </Box>
        </Card>

        <Card>
          <Box padding="400">
            <BlockStack gap="300">
              <Text as="h2" variant="headingSm">Your requests</Text>

              {campaigns.length === 0 ? (
                <Text as="p" tone="subdued">
                  You have not asked for a placement yet.
                </Text>
              ) : (
                <BlockStack gap="300">
                  {campaigns.map((campaign) => (
                    <BlockStack gap="100" key={campaign.id}>
                      <InlineStack gap="200" blockAlign="center">
                        <Text as="span" fontWeight="medium">{campaign.name}</Text>
                        <Badge tone={STATUS_TONE[campaign.status]}>{campaign.status}</Badge>
                        <Text as="span" tone="subdued" variant="bodySm">
                          {PLACEMENT_LABEL[campaign.placement] ?? campaign.placement}
                          {campaign.startsOn
                            ? ` · from ${new Date(campaign.startsOn).toLocaleDateString()}`
                            : ''}
                          {campaign.endsOn
                            ? ` to ${new Date(campaign.endsOn).toLocaleDateString()}`
                            : ''}
                        </Text>
                      </InlineStack>

                      {campaign.awaiting ? (
                        <Text as="span" tone="subdued" variant="bodySm">
                          {`Waiting on ${campaign.awaiting}.`}
                        </Text>
                      ) : null}

                      {campaign.decisionReason ? (
                        <Text as="span" tone="subdued" variant="bodySm">
                          {`The platform said: ${campaign.decisionReason}`}
                        </Text>
                      ) : null}

                      {canManage && (campaign.status === 'draft' || campaign.status === 'submitted') ? (
                        <InlineStack gap="200">
                          {campaign.status === 'draft' ? (
                            <Button
                              size="slim"
                              loading={pending}
                              onClick={() => act(() => submitCampaign(partnerId, campaign.id))}
                            >
                              Send to the platform
                            </Button>
                          ) : null}
                          <Button
                            size="slim"
                            loading={pending}
                            onClick={() => act(() => withdrawCampaign(partnerId, campaign.id))}
                          >
                            Withdraw
                          </Button>
                        </InlineStack>
                      ) : null}
                    </BlockStack>
                  ))}
                </BlockStack>
              )}
            </BlockStack>
          </Box>
        </Card>

        {canManage ? (
          <Card>
            <Box padding="400">
              <BlockStack gap="300">
                <Text as="h2" variant="headingSm">Ask for a placement</Text>

                {apps.length === 0 ? (
                  <Text as="p" tone="subdued">
                    {/*
                      * No apps means nothing to promote. A form here would collect
                      * a request the server would refuse — the dead control R5 is
                      * about, one step earlier.
                      */}
                    You have no apps to promote yet. Publish one first.
                  </Text>
                ) : (
                  <>
                    <TextField
                      label="What is this for?"
                      value={name}
                      autoComplete="off"
                      disabled={pending}
                      onChange={setName}
                      helpText="A name you will recognise in this list."
                    />
                    <Select
                      label="App"
                      options={apps.map((app) => ({ label: app.name, value: app.id }))}
                      value={appId}
                      disabled={pending}
                      onChange={setAppId}
                    />
                    <Select
                      label="Placement"
                      options={placements.map((entry) => ({
                        label: PLACEMENT_LABEL[entry] ?? entry,
                        value: entry,
                      }))}
                      value={placement}
                      disabled={pending}
                      onChange={setPlacement}
                    />
                    <InlineStack gap="200">
                      <TextField
                        label="From"
                        type="date"
                        value={startsOn}
                        autoComplete="off"
                        disabled={pending}
                        onChange={setStartsOn}
                      />
                      <TextField
                        label="To"
                        type="date"
                        value={endsOn}
                        autoComplete="off"
                        disabled={pending}
                        onChange={setEndsOn}
                      />
                    </InlineStack>
                    <TextField
                      label="Anything the platform should know"
                      value={note}
                      autoComplete="off"
                      multiline={3}
                      disabled={pending}
                      onChange={setNote}
                    />
                    <div>
                      <Button
                        loading={pending}
                        disabled={name.trim() === '' || appId === ''}
                        onClick={create}
                      >
                        Save as draft
                      </Button>
                    </div>
                  </>
                )}
              </BlockStack>
            </Box>
          </Card>
        ) : null}
      </BlockStack>
    </Page>
  );
}
