'use client';

/**
 * Web · components/PartnerSettings.tsx
 * The partner organisation's own settings.
 *
 * The gear pointed at the overview until now, which was honest only in the
 * sense that it did not 404 — it told you this organisation has no settings,
 * which is not true: it has a name, an owner, and people with seats.
 *
 * What it lists is what this install can actually open, decided by the same
 * grants the rail is composed from — not by re-reading the role and hoping the
 * two rules agree. API clients are in the contract and not yet served, so they
 * are named as absent rather than linked into a 404 (R5).
 * Layer: web.
 */

import { BlockStack, Box, Card, Link, Page, Text, useTranslate } from '@deservefirst/ui';
import { partnerPaths } from '@deservefirst/contracts';

export interface PartnerSettingsProps {
  readonly partnerId: string;
  readonly partnerName: string;
  readonly role: 'owner' | 'admin' | 'member';
  /** The server's answer about this seat; the same set the rail is filtered by. */
  readonly permissions: readonly string[];
}

export function PartnerSettings({
  partnerId,
  partnerName,
  role,
  permissions,
}: PartnerSettingsProps) {
  const mayManageStaff = permissions.includes('partner.staff.manage');

  const t = useTranslate();

  /**
   * The organisation's own name, or the stand-in key the route hands down when
   * it could not read one.
   *
   * Resolved ONCE, here, because `t()` returns what it does not recognise: a
   * real name passes through (**B67-003**) and the stand-in becomes « Cette
   * organisation » instead of reaching a reader as a raw key.
   */
  const name = t(partnerName);

  return (
    <Page title={t('nav.partner.settings')} subtitle={t('page.partnerSettings.sub', { name })}>
      <BlockStack gap="400">
        <Card>
          <Box padding="600">
            <BlockStack gap="200" inlineAlign="start">
              <Text as="h2" variant="headingMd">
                Organisation
              </Text>
              <Text as="p">{name}</Text>
              <Text as="p" tone="subdued">
                Your seat here: {role}.
              </Text>
            </BlockStack>
          </Box>
        </Card>

        <Card>
          <Box padding="600">
            <BlockStack gap="200" inlineAlign="start">
              <Text as="h3" variant="headingSm">
                People
              </Text>
              {mayManageStaff ? (
                <Text as="p">
                  <Link url={partnerPaths.team(partnerId)}>Team</Link> — who works here
                  and what they can open.
                </Text>
              ) : (
                <Text as="p" tone="subdued">
                  Only an owner can change who works here.
                </Text>
              )}
            </BlockStack>
          </Box>
        </Card>

        <Card>
          <Box padding="600">
            <BlockStack gap="200" inlineAlign="start">
              <Text as="h3" variant="headingSm">
                API access
              </Text>
              <Text as="p" tone="subdued">
                Partner API clients are not served in this install yet. When they are,
                they appear here — this page does not link to them until then.
              </Text>
            </BlockStack>
          </Box>
        </Card>
      </BlockStack>
    </Page>
  );
}
