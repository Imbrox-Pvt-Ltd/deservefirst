'use client';

/**
 * Web · components/CustomerEvents.tsx
 * The custom pixels of a store: the list, and one of them on its own page.
 *
 * What is written here runs in every visitor's browser, but never in the page:
 * the storefront gives it a frame of its own that can reach neither the page
 * nor its cookies. The editor says so, because code copied from elsewhere often
 * counts on both.
 * Layer: web.
 */

import { settingsPaths } from '@deservefirst/contracts';
import {
  Badge, Banner, BlockStack, Button, Checkbox, EmptyState, InlineStack, Modal, SettingsCard, SettingsRow, SettingsRows, Text, TextField, toast, useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { addPixel, deletePixel, savePixel } from '../app/actions/visitor-privacy';
import { PURPOSES, type PixelDto, type PrivacyDto } from '../lib/visitor-settings';
import { Choices } from './Choices';
import { SaveFrame, useRefusalText, type Refusal } from './content/SaveFrame';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

const NAME_MAX = 50;
/** The events a page tells, as the storefront names them. */
const EVENTS = [
  'page_viewed', 'article_viewed', 'product_viewed', 'collection_viewed', 'search_submitted', 'form_submitted', 'all_events',
] as const;
const EXAMPLE = `analytics.subscribe('page_viewed', (event) => {
  fetch('https://example.com/collect', {
    method: 'POST',
    mode: 'no-cors',
    keepalive: true,
    body: JSON.stringify({ name: event.name, url: event.data.page.url }),
  });
});`;

export function PixelBadge({ pixel }: { readonly pixel: PixelDto }) {
  const t = useTranslate();
  return pixel.connected
    ? <Badge tone="success">{t('pixel.connected')}</Badge>
    : <Badge>{t('pixel.disconnected')}</Badge>;
}

export function CustomerEvents({ handle, pixels, canChange, onGo }: {
  readonly handle: string;
  readonly pixels: readonly PixelDto[];
  readonly canChange: boolean;
  onGo?(href: string): void;
}) {
  const t = useTranslate();
  const said = useRefusalText();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [pending, run] = useFormWork((error) => setRefusal({ error }));
  useUnsavedChanges(adding && name.trim() !== '' && !pending);

  const add = () => {
    if (pending) return;
    run(async () => {
      setRefusal(null);
      const result = await addPixel(handle, name);
      if (!result.ok || !result.data) return setRefusal(result);
      router.push(settingsPaths.customPixel(handle, result.data.id));
    });
  };
  const button = canChange ? <Button onClick={() => { setRefusal(null); setName(''); setAdding(true); }}>{t('pixel.add')}</Button> : undefined;

  return (
    <>
      {canChange ? null : <Banner tone="info">{t('pixel.readOnly')}</Banner>}
      {pixels.length === 0 ? (
        <SettingsCard title={t('pixel.list')}>
          <EmptyState heading={t('pixel.empty.title')} description={t('pixel.empty.body')} />
          {button ? <InlineStack align="center">{button}</InlineStack> : null}
        </SettingsCard>
      ) : (
        <SettingsCard title={t('pixel.list')} description={t('pixel.list.help')} actions={button}>
          <SettingsRows>
            {pixels.map((pixel) => (
              <SettingsRow
                key={pixel.id}
                icon="customer-events"
                href={settingsPaths.customPixel(handle, pixel.id)}
                onGo={onGo}
                name={pixel.name}
                line={pixel.purposes.length === 0
                  ? t('pixel.line.always')
                  : t('pixel.line.after', { purposes: pixel.purposes.map((purpose) => t(`pixel.purpose.${purpose}`)).join(', ') })}
                end={<PixelBadge pixel={pixel} />}
              />
            ))}
          </SettingsRows>
        </SettingsCard>
      )}

      <Modal
        open={adding}
        title={t('pixel.add')}
        onClose={() => setAdding(false)}
        primaryAction={{ content: t('pixel.add'), onAction: add, loading: pending, disabled: pending }}
        secondaryAction={{ content: t('preferences.cancel'), onAction: () => setAdding(false) }}
        holdsWork={name.trim() !== ''}
      >
        <form noValidate onSubmit={(event) => { event.preventDefault(); add(); }}>
          <TextField
            label={t('pixel.name')}
            value={name}
            maxLength={NAME_MAX}
            autoFocus
            autoComplete="off"
            error={refusal ? said(refusal) : undefined}
            onChange={setName}
          />
        </form>
      </Modal>
    </>
  );
}

type Draft = Pick<PixelDto, 'name' | 'code' | 'purposes' | 'sellsData'>;
const draftOf = ({ name, code, purposes, sellsData }: PixelDto): Draft => ({ name, code, purposes, sellsData });

export function PixelEditor({ handle, pixel: given, banner, canChange, onGo }: {
  readonly handle: string;
  readonly pixel: PixelDto;
  readonly banner: PrivacyDto['banner'];
  readonly canChange: boolean;
  onGo?(href: string): void;
}) {
  const t = useTranslate();
  const purposes = PURPOSES.map((purpose) => [purpose, t(`pixel.purpose.${purpose}`)] as const);
  const router = useRouter();
  const [saved, setSaved] = useState(given);
  const [draft, setDraft] = useState(() => draftOf(given));
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [removing, setRemoving] = useState(false);
  const [left, setLeft] = useState(false);
  const [pending, run] = useFormWork((error) => setRefusal({ error }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(saved));
  useUnsavedChanges(dirty && !left);
  const locked = !canChange || pending;
  const set = (change: Partial<Draft>) => setDraft((was) => ({ ...was, ...change }));

  const send = (change: Partial<PixelDto>, words: string) =>
    run(async () => {
      setRefusal(null);
      const result = await savePixel(handle, saved.id, change, saved.version);
      if (!result.ok || !result.data) return setRefusal(result);
      setSaved(result.data);
      setDraft(draftOf(result.data));
      toast(t(words));
      router.refresh();
    });
  const remove = () =>
    run(async () => {
      setRefusal(null);
      const result = await deletePixel(handle, saved.id);
      setRemoving(false);
      if (!result.ok) return setRefusal({ ...result, again: remove });
      setLeft(true);
      router.push(settingsPaths.customerEvents(handle));
    });

  return (
    <SaveFrame
      dirty={dirty}
      saving={pending}
      refusal={refusal}
      onSave={() => send(draft, 'state.saved')}
      onDiscard={() => { setDraft(draftOf(saved)); setRefusal(null); }}
      onReload={() => window.location.reload()}
    >
      <BlockStack gap="600">
        {canChange ? null : <Banner tone="info">{t('pixel.readOnly')}</Banner>}
        <SettingsCard
          title={t('pixel.status')}
          actions={canChange ? (
            <Button
              variant={saved.connected ? 'secondary' : 'primary'}
              // What is typed is not what would be connected.
              disabled={pending || dirty || (!saved.connected && saved.code.trim() === '')}
              onClick={() => send({ connected: !saved.connected }, saved.connected ? 'pixel.nowDisconnected' : 'pixel.nowConnected')}
            >
              {t(saved.connected ? 'pixel.disconnect' : 'pixel.connect')}
            </Button>
          ) : undefined}
        >
          <Text as="p">{t(saved.connected ? 'pixel.status.connected' : 'pixel.status.disconnected')}</Text>
          {saved.connected && saved.purposes.length > 0 && !banner.on ? (
            <Banner tone="warning" title={t('pixel.waits.title')} action={onGo ? { content: t('privacy.banner.title'), onAction: () => onGo(settingsPaths.consentBanner(handle)) } : undefined}>
              {t('pixel.waits.body')}
            </Banner>
          ) : null}
        </SettingsCard>

        <SettingsCard title={t('privacy.waits.pixel')}>
          <Choices
            legend={t('pixel.permission')}
            name="permission"
            value={draft.purposes.length > 0 ? 'required' : 'none'}
            disabled={locked}
            options={[
              { value: 'required', label: t('pixel.permission.required'), help: t('pixel.permission.required.help') },
              { value: 'none', label: t('pixel.permission.none'), help: t('pixel.permission.none.help') },
            ]}
            onChange={(value) => set({ purposes: value === 'none' ? [] : saved.purposes.length > 0 ? saved.purposes : ['analytics', 'marketing'] })}
          />
          {draft.purposes.length > 0 ? (
            <div role="group" aria-label={t('pixel.purposes')} style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
              {purposes.map(([purpose, name]) => (
                <Checkbox
                  key={purpose}
                  label={name}
                  checked={draft.purposes.includes(purpose)}
                  // The last one is given up with "not required", which says what that means.
                  disabled={locked || (draft.purposes.length === 1 && draft.purposes[0] === purpose)}
                  onChange={(on) => set({ purposes: PURPOSES.filter((one) => (one === purpose ? on : draft.purposes.includes(one))) })}
                />
              ))}
            </div>
          ) : null}
          <Checkbox
            label={t('pixel.sells')}
            helpText={t('pixel.sells.help')}
            checked={draft.sellsData}
            disabled={locked}
            onChange={(sellsData) => set({ sellsData })}
          />
        </SettingsCard>

        <SettingsCard title={t('pixel.code')} description={t('pixel.code.help')}>
          <TextField
            label={t('pixel.name')}
            value={draft.name}
            maxLength={NAME_MAX}
            autoComplete="off"
            disabled={locked}
            onChange={(name) => set({ name })}
          />
          <TextField
            label={t('pixel.javascript')}
            value={draft.code}
            multiline={16}
            monospaced
            autoComplete="off"
            placeholder={EXAMPLE}
            disabled={locked}
            onChange={(code) => set({ code })}
          />
          <Text as="p" tone="subdued" variant="bodySm">{t('pixel.events', { events: EVENTS.join(', ') })}</Text>
          <Text as="p" tone="subdued" variant="bodySm">{t('pixel.alone')}</Text>
        </SettingsCard>

        {canChange ? (
          <InlineStack align="end">
            <Button tone="critical" disabled={pending} onClick={() => setRemoving(true)}>{t('pixel.delete')}</Button>
          </InlineStack>
        ) : null}
      </BlockStack>

      <Modal
        open={removing}
        title={t('pixel.delete.title', { name: saved.name })}
        onClose={() => setRemoving(false)}
        destructive
        primaryAction={{ content: t('pixel.delete'), onAction: remove, loading: pending, disabled: pending }}
        secondaryAction={{ content: t('preferences.cancel'), onAction: () => setRemoving(false) }}
      >
        <Text as="p">{t('pixel.delete.body')}</Text>
      </Modal>
    </SaveFrame>
  );
}
