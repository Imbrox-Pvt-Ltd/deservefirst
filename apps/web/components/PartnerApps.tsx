'use client';

/**
 * Web · components/PartnerApps.tsx
 * The agency's apps: what they ask merchants for, and their client credentials.
 *
 * The client secret appears exactly once, at registration, and the screen says
 * so plainly rather than letting a developer assume they can come back for it.
 * There is no endpoint that returns it — losing it means registering again,
 * which is the correct trade for a credential that grants every install.
 * Layer: web.
 */

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';
import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Checkbox,
  Icon,
  IndexTable,
  Link,
  Modal,
  Page,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';
import { developerPaths } from '@deservefirst/contracts';

import { registerApp, setAppStatus } from '../app/actions/apps';
import { SearchedList } from './SearchedList';
import type { AppScopeDto, PartnerAppDto } from '../lib/types';

export interface PartnerAppsProps {
  readonly partnerId: string;
  readonly apps: readonly PartnerAppDto[];
  readonly scopes: readonly AppScopeDto[];
}

export function PartnerApps({ partnerId, apps, scopes }: PartnerAppsProps) {
  const t = useTranslate();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [redirect, setRedirect] = useState('');
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [issued, setIssued] = useState<{ clientId: string; clientSecret: string } | null>(null);

  const toggle = (key: string) =>
    setChosen((current) =>
      current.includes(key) ? current.filter((entry) => entry !== key) : [...current, key],
    );

  const ready = name.trim() !== '' && handle.trim() !== '' && redirect.trim() !== '' && !pending;
  const create = () => {
    if (!ready) return;
    startTransition(async () => {
      setError(null);
      const result = await registerApp(partnerId, {
        name: name.trim(),
        handle: handle.trim().toLowerCase(),
        appUrl: null,
        redirectUris: [redirect.trim()],
        requestedScopes: chosen,
      });
      if (!result.ok || !result.clientSecret) {
        setError(result.error ?? t('state.actionFailed'));
        return;
      }
      setIssued({ clientId: result.clientId!, clientSecret: result.clientSecret });
      setCreating(false);
      setName('');
      setHandle('');
      setRedirect('');
      setChosen([]);
      router.refresh();
    });
  };
  const publish = (entry: PartnerAppDto) =>
    startTransition(async () => {
      setError(null);
      const result = await setAppStatus(partnerId, entry.id, 'published', entry.version);
      if (!result.ok) setError(result.error ?? t('state.actionFailed'));
      router.refresh();
    });

  // Grouped as the consent screen groups them: feature, then read before write.
  const byFeature = new Map<string, AppScopeDto[]>();
  for (const scope of scopes) {
    byFeature.set(scope.feature, [...(byFeature.get(scope.feature) ?? []), scope]);
  }

  const failure = error ? (
    <Banner tone="critical" title={t('partnerApps.failed')}>
      <Text as="p">{error}</Text>
    </Banner>
  ) : null;

  return (
    <Page
      fullWidth
      title={t('partnerApps.title')}
      primaryAction={{
        content: t('partnerApps.create'),
        onAction: () => {
          setError(null);
          setCreating(true);
        },
      }}
    >
      <BlockStack gap="400">
        {creating ? null : failure}

        {issued ? (
          <Banner tone="warning" title={t('partnerApps.secret.title')}>
            <BlockStack gap="200">
              <Text as="p">
                {t('partnerApps.secret.body')}
              </Text>
              <Box background="surfaceSecondary" padding="300" borderRadius="200">
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm">
                    <code>client_id: {issued.clientId}</code>
                  </Text>
                  <Text as="p" variant="bodySm" breakWord>
                    <code>client_secret: {issued.clientSecret}</code>
                  </Text>
                </BlockStack>
              </Box>
            </BlockStack>
          </Banner>
        ) : null}

        <SearchedList
          items={apps}
          words={(entry) => [entry.name, entry.handle, entry.clientId]}
          label={t('partnerApps.search')}
          empty={{ title: t('partnerApps.empty.title'), body: t('partnerApps.empty.body') }}
        >
          {(found) => (
            <IndexTable
              resourceName={{ singular: t('partner.list.app'), plural: t('partner.list.app.plural') }}
              itemCount={found.length}
              selectable={false}
              headings={[
                { title: t('partnerApps.field.name') },
                { title: t('partnerApps.column.status') },
                { title: t('partnerApps.column.asks') },
                { title: t('app.credentials.id') },
                { title: '' },
              ]}
            >
              {found.map((entry, index) => {
                const url = developerPaths.app(partnerId, entry.id);
                return (
                  <IndexTable.Row id={entry.id} key={entry.id} position={index} onClick={() => router.push(url)}>
                    <IndexTable.Cell asHeader>
                      <span className="dfd-named">
                        <span className="dfd-tile dfd-tile--app" aria-hidden="true"><Icon name="apps" size={16} outline /></span>
                        <Link url={url} removeUnderline>{entry.name}</Link>
                      </span>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <Badge tone={entry.status === 'published' ? 'success' : undefined}>
                        {t(`apps.status.${entry.status}`)}
                      </Badge>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <Text as="span" tone="subdued">
                        {entry.requestedScopes.length > 0 ? entry.requestedScopes.join(', ') : t('partnerApps.asksNothing')}
                      </Text>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <Text as="span" tone="subdued" variant="bodySm"><code>{entry.clientId}</code></Text>
                    </IndexTable.Cell>
                    <IndexTable.Cell alignment="end">
                      {entry.status === 'draft' ? (
                        // The row opens the app; this button does not.
                        <span onClick={(event) => event.stopPropagation()}>
                          <Button disabled={pending} onClick={() => publish(entry)}>{t('partnerApps.publish')}</Button>
                        </span>
                      ) : null}
                    </IndexTable.Cell>
                  </IndexTable.Row>
                );
              })}
            </IndexTable>
          )}
        </SearchedList>
      </BlockStack>

      <Modal
        open={creating}
        title={t('partnerApps.create')}
        onClose={() => {
          if (!pending) setCreating(false);
        }}
        secondaryAction={{ content: t('partnerStores.dev.cancel'), disabled: pending, onAction: () => setCreating(false) }}
        primaryAction={{ content: t('partnerApps.create'), loading: pending, disabled: !ready, onAction: create }}
      >
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            create();
          }}
        >
          <BlockStack gap="300">
            {failure}
            <TextField label={t('partnerApps.field.name')} value={name} onChange={setName} autoComplete="off" />
            <TextField
              label={t('partnerApps.field.handle')}
              value={handle}
              onChange={setHandle}
              autoComplete="off"
              helpText={t('partnerApps.field.handle.help')}
            />
            <TextField
              label={t('partnerApps.field.redirect')}
              value={redirect}
              onChange={setRedirect}
              autoComplete="off"
              helpText={t('partnerApps.field.redirect.help')}
            />

            <Text as="h3" variant="headingSm">
              {t('partnerApps.register.scopes')}
            </Text>
            {[...byFeature.entries()].map(([feature, entries]) => (
              <BlockStack key={feature} gap="100">
                <Text as="span" tone="subdued" variant="bodySm">
                  {feature}
                </Text>
                {entries.map((scope) => (
                  <Checkbox
                    key={scope.key}
                    label={scope.restricted ? t('app.scope.needsApproval', { name: scope.label }) : scope.label}
                    helpText={scope.description}
                    checked={chosen.includes(scope.key)}
                    onChange={() => toggle(scope.key)}
                  />
                ))}
              </BlockStack>
            ))}

            {/* The dialog's own button stands outside: this is what Enter presses. */}
            <button type="submit" hidden />
          </BlockStack>
        </form>
      </Modal>
    </Page>
  );
}
