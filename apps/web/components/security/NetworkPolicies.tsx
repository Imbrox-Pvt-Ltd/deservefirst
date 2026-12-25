'use client';

/**
 * Web · components/security/NetworkPolicies.tsx
 * The addresses an organization lets in, one policy a row.
 * Layer: web.
 */

import { Badge, Banner, BlockStack, Box, Button, SettingsCard, SettingsRow, SettingsRows, Text, useTranslate } from '@deservefirst/ui';

import { policyPath, type NetworkPoliciesDto, type SecurityPlaces } from '../../lib/organization-security';

export function NetworkPolicies({ network, places, onGo }: {
  readonly network: NetworkPoliciesDto;
  readonly places: SecurityPlaces;
  onGo(href: string): void;
}) {
  const t = useTranslate();
  const { policies, addressesKnown } = network;
  const create = `${places.policies}/new`;
  const holds = (who: 'apps' | 'people') =>
    policies.some(({ enabled, appliesTo }) => enabled && (appliesTo === who || appliesTo === 'everyone'));

  return (
    <BlockStack gap="600">
      {addressesKnown ? null : <Banner tone="warning">{t('network.error.addressesUnknown')}</Banner>}
      <SettingsCard>
        {policies.length === 0 ? (
          <Box padding="600">
            <BlockStack gap="300" inlineAlign="center">
              <Text as="p" alignment="center">{t('network.none')}</Text>
              <Button icon="plus" url={create} onClick={() => onGo(create)}>{t('network.create')}</Button>
            </BlockStack>
          </Box>
        ) : (
          <SettingsRows>
            {policies.map((policy) => (
              <SettingsRow
                key={policy.id}
                href={policyPath(places, policy.id)}
                onGo={onGo}
                name={policy.name}
                line={[
                  t(`network.appliesTo.${policy.appliesTo}`),
                  t(policy.addresses.length === 1 ? 'network.count.one' : 'network.count.many', { count: policy.addresses.length }),
                ].join(' · ')}
                end={<Badge tone={policy.enabled ? 'success' : undefined}>{t(policy.enabled ? 'network.on' : 'network.off')}</Badge>}
              />
            ))}
          </SettingsRows>
        )}
      </SettingsCard>
      {policies.length > 0 ? (
        <Text as="p" tone="subdued">
          {[t(holds('people') ? 'network.people.checked' : 'network.people.open'), t(holds('apps') ? 'network.apps.checked' : 'network.apps.open')].join(' ')}
        </Text>
      ) : null}
    </BlockStack>
  );
}
