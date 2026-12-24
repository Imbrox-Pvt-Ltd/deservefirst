'use client';

/**
 * Web · components/DomainSettings.tsx
 * Connecting a hostname, and getting it verified.
 *
 * The screen's real job is not the list — it is the gap between claiming a
 * domain and it working. That gap is DNS, it is measured in hours, and it is
 * where a merchant either succeeds or gives up and opens a support ticket. So
 * the DNS records are shown as literal name/value pairs to copy, the status
 * says which of the two checks has passed, and every pending domain carries the
 * exact next step rather than the word "pending".
 *
 * The platform subdomain is stated up front and never presented as removable,
 * because it is the thing that keeps working while the rest of this is in
 * progress. A merchant who thinks connecting a domain might break their shop
 * does it at 2am on a Sunday, or not at all.
 * Layer: web.
 */

import { useState } from 'react';

import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  ButtonGroup,
  InlineStack,
  Modal,
  SettingsCard,
  SettingsRow,
  SettingsRows,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import { checkDomain, type DomainFinding } from '../app/actions/domain-check';
import { connectDomain, disconnectDomain, makeDomainPrimary } from '../app/actions/domains';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

interface DnsRecord {
  readonly type: string;
  readonly name: string;
  readonly value: string;
}

export interface DomainDto {
  readonly id: string;
  readonly host: string;
  readonly role: 'primary' | 'alias';
  readonly status: 'pending' | 'verified' | 'failed';
  readonly verifiedAt: string | null;
  readonly records: { readonly ownership: DnsRecord; readonly connectivity: DnsRecord | null };
}

export interface DomainSettingsProps {
  readonly handle: string;
  readonly domains: readonly DomainDto[];
  /** The hostname this store always answers on, whatever else is connected. */
  readonly platformHost: string | null;
  /** False where the people who run the platform have not said where a domain points. */
  readonly setUp?: boolean;
}

export function DomainSettings({ handle, domains, platformHost, setUp = true }: DomainSettingsProps) {
  const [connecting, setConnecting] = useState(false);
  const [host, setHost] = useState('');
  const [error, setError] = useState<string | null>(null);
  /** Keyed by domain, because two checks can be in flight at once. */
  const [findings, setFindings] = useState<Record<string, DomainFinding>>({});
  const [pending, startTransition] = useFormWork(setError);
  /** The domain somebody asked to disconnect, until they say yes or no. */
  const [leaving, setLeaving] = useState<DomainDto | null>(null);
  useUnsavedChanges(host.trim() !== '');
  const t = useTranslate();

  const run = (work: () => Promise<{ ok: boolean; error?: string; finding?: DomainFinding }>, id?: string) =>
    startTransition(async () => {
      setError(null);
      const result = await work();

      if (!result.ok) {
        setError(result.error ?? t('state.actionFailed'));
        return;
      }
      // The platform decides what a check found; deciding it again here would
      // give the merchant a second answer that could disagree.
      const { finding } = result;
      if (id && finding) setFindings((current) => ({ ...current, [id]: finding }));
    });

  const primary = domains.find((domain) => domain.role === 'primary' && domain.status === 'verified');

  const problem = error ? (
    <Banner tone="critical" onDismiss={() => setError(null)}>
      {error}
    </Banner>
  ) : null;
  const connect = () => {
    if (host.trim() === '' || pending) return;
    run(async () => {
      const result = await connectDomain(handle, host.trim());
      if (result.ok) {
        setHost('');
        setConnecting(false);
      }
      return result;
    });
  };

  return (
    <BlockStack gap="600">
      {connecting ? null : problem}

      <SettingsCard
        title={t('domains.list')}
        description={t(setUp ? 'domains.subtitle' : 'domains.error.notSetUp')}
        actions={
          setUp ? <Button onClick={() => { setError(null); setConnecting(true); }}>{t('domains.title')}</Button> : undefined
        }
      >
        <SettingsRows>
          {platformHost ? (
            <SettingsRow
              name={platformHost}
              // The reassurance that makes somebody willing to try the rest of this screen.
              line={primary ? t('domains.own.redirects', { host: primary.host }) : t('domains.own')}
              end={primary ? undefined : <Badge tone="info">{t('domains.primary')}</Badge>}
            />
          ) : null}
          {/* The primary first: it is the address people see. */}
          {[...domains].sort((a, b) => Number(b.role === 'primary') - Number(a.role === 'primary')).map((domain) => (
            <DomainRow
              key={domain.id}
              domain={domain}
              finding={findings[domain.id]}
              pending={pending}
              onVerify={() => run(() => checkDomain(handle, domain.id), domain.id)}
              onPrimary={() => run(() => makeDomainPrimary(handle, domain.id))}
              onDisconnect={() => setLeaving(domain)}
            />
          ))}
        </SettingsRows>
      </SettingsCard>

      {/* Closing it keeps what was typed: a refusal is often looked up elsewhere first. */}
      <Modal
        open={connecting}
        title={t('domains.title')}
        onClose={() => setConnecting(false)}
        primaryAction={{ content: t('domains.connect'), loading: pending, disabled: pending || host.trim() === '', onAction: connect }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setConnecting(false) }}
      >
        <form noValidate onSubmit={(event) => { event.preventDefault(); connect(); }}>
          <BlockStack gap="300">
            {problem}
            <TextField
              label={t('domains.field.domain')}
              autoComplete="off"
              placeholder={t('domains.field.domain.placeholder')}
              helpText={t('domains.field.domain.help')}
              value={host}
              disabled={pending}
              onChange={setHost}
            />
          </BlockStack>
        </form>
      </Modal>

      <Modal
        open={leaving !== null}
        destructive
        title={t('domains.disconnect.title', { host: leaving?.host ?? '' })}
        onClose={() => setLeaving(null)}
        primaryAction={{
          content: t('domains.disconnect'),
          loading: pending,
          disabled: pending,
          onAction: () => {
            const { id } = leaving!;
            run(async () => {
              const result = await disconnectDomain(handle, id);
              // Closed either way: a refusal is said at the top of the screen.
              setLeaving(null);
              return result;
            });
          },
        }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setLeaving(null) }}
      >
        <BlockStack gap="200">
          <Text as="p">{t(effectOf(leaving), { address: platformHost ?? handle })}</Text>
          <Text as="p">{t('domains.disconnect.again')}</Text>
        </BlockStack>
      </Modal>
    </BlockStack>
  );
}

/** What visitors lose. Nothing, for a domain that never led here. */
function effectOf(domain: DomainDto | null): string {
  if (domain?.status !== 'verified') return 'domains.disconnect.pending';
  return domain.role === 'primary' ? 'domains.disconnect.primary' : 'domains.disconnect.verified';
}

function DomainRow({
  domain,
  finding,
  pending,
  onVerify,
  onPrimary,
  onDisconnect,
}: {
  domain: DomainDto;
  finding?: DomainFinding;
  pending: boolean;
  onVerify: () => void;
  onPrimary: () => void;
  onDisconnect: () => void;
}) {
  const t = useTranslate();
  const verified = domain.status === 'verified';

  return (
    <li className="df-setrow">
      <div className="df-setrow__main">
      <BlockStack gap="300">
        <InlineStack align="space-between" blockAlign="center">
          <InlineStack gap="200" blockAlign="center">
            <Text as="h3" variant="headingSm">
              {domain.host}
            </Text>
            {domain.role === 'primary' && <Badge tone="info">{t('domains.primary')}</Badge>}
            <Badge tone={verified ? 'success' : 'attention'}>
              {verified ? t('domains.verified') : t('domains.waiting')}
            </Badge>
          </InlineStack>

          <ButtonGroup>
            <Button loading={pending} onClick={onVerify}>
              {t('domains.check')}
            </Button>
            {/**
             * Offered only once a domain is verified. An unverified primary
             * would redirect the whole storefront to a hostname that does not
             * reach us — the shop would go dark, from one click.
             */}
            {verified && domain.role !== 'primary' && (
              <Button loading={pending} onClick={onPrimary}>
                {t('domains.makePrimary')}
              </Button>
            )}
            <Button tone="critical" variant="tertiary" loading={pending} onClick={onDisconnect}>
              {t('domains.disconnect')}
            </Button>
          </ButtonGroup>
        </InlineStack>

        {finding && (
          <Banner tone={verified ? 'success' : 'info'}>{t(finding.reason, finding.params)}</Banner>
        )}

        {/**
         * The records stay visible after verification rather than disappearing.
         *
         * A merchant migrating registrars needs to reproduce them, and a domain
         * that verified once and shows nothing is impossible to re-create
         * without asking us what it used to say.
         */}
        <details open={!verified}>
        <summary>{t('domains.records')}</summary>
        <BlockStack gap="200">
          {domain.records.connectivity ? (
            <Text as="p" variant="bodySm" tone="subdued">
              {t('domains.records.lead')}
            </Text>
          ) : null}
          <RecordRow label={t('domains.ownership')} record={domain.records.ownership} />
          {domain.records.connectivity ? (
            <RecordRow label={t('domains.traffic')} record={domain.records.connectivity} />
          ) : verified ? null : (
            <Text as="p" variant="bodySm">
              {t('domains.error.notSetUp')}
            </Text>
          )}
        </BlockStack>
        </details>
      </BlockStack>
      </div>
    </li>
  );
}

/**
 * One DNS record, laid out as a registrar's own form asks for it.
 *
 * Type, name and value in that order and separately selectable, because the
 * next thing that happens to these values is that somebody copies them one at a
 * time into three boxes on another website.
 */
function RecordRow({ label, record }: { label: string; record: DnsRecord }) {
  const t = useTranslate();

  return (
    <Box background="surfaceSecondary" padding="300" borderRadius="200">
      <BlockStack gap="100">
        <Text as="span" variant="bodySm" tone="subdued">
          {/*
            * The whole line is one key rather than a label glued to " · " and
            * a type. Word order around a record's name is not universal, and a
            * sentence assembled in JSX cannot be reordered by a translator.
            */}
          {t('domains.record.suffix', { label, type: record.type })}
        </Text>
        <InlineStack gap="400" wrap>
          <Field label={t('domains.record.name')} value={record.name} />
          <Field label={t('domains.record.value')} value={record.value} />
        </InlineStack>
      </BlockStack>
    </Box>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <BlockStack gap="50">
      <Text as="span" variant="bodyXs" tone="subdued">
        {label}
      </Text>
      {/* Monospace and breakable: these are long, and a wrapped token that
          cannot be selected cleanly is one that gets pasted wrong. */}
      <Text as="span" variant="bodySm" breakWord fontWeight="medium">
        <span style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{value}</span>
      </Text>
    </BlockStack>
  );
}
