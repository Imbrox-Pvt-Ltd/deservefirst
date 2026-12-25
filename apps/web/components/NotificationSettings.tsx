'use client';

/**
 * Web · components/NotificationSettings.tsx
 * The emails this store sends and the pages about them: who hears from it, the
 * emails to the people who work here, and the webhooks.
 *
 * Only what is really sent is listed. Nothing here writes to customers yet, so
 * that page says so instead of offering switches that switch nothing.
 * Layer: web.
 */

import { settingsPaths, storePaths } from '@deservefirst/contracts';
import {
  Badge, Banner, BlockStack, Button, EmptyState, Menu, Modal, Select, SettingsCard, SettingsRow, SettingsRows, Switch, Text, toast, useTranslate,
} from '@deservefirst/ui';
import type { Translator } from '@deservefirst/ui';
import { useState } from 'react';

import { addRecipient, removeRecipient, switchNotification } from '../app/actions/notifications';
import type { ContentResult } from '../lib/content-admin';
import type { NotificationPage } from '../lib/notification-pages';
import type { NotificationPersonDto, NotificationsDto, StoreProfileDto } from '../lib/types';
import { useRefusalText } from './content/SaveFrame';
import { StoreEmail } from './StoreProfileSettings';
import { WebhookSettings, type WebhookSettingsProps } from './WebhookSettings';
import { useFormWork } from './platform/use-form-work';

export const notificationTitle = (t: Translator, page: NotificationPage): string =>
  page === 'customer' ? t('notifications.customer') : page === 'staff' ? t('notifications.staff') : t('notifications.webhooks');

export interface NotificationView {
  /** Null on the first page. */
  readonly page: NotificationPage | null;
  /** Null when the store has no site, or this person may not read its settings. */
  readonly overview: NotificationsDto | null;
  readonly canRead: boolean;
}

export function NotificationSettings({ view, profile, canManageSettings, onGo, ...webhooks }: WebhookSettingsProps & {
  readonly view: NotificationView;
  readonly profile: StoreProfileDto | null;
  readonly canManageSettings: boolean;
  onGo?(href: string): void;
}) {
  const t = useTranslate();
  const { handle, canManage } = webhooks;
  if (view.page === 'webhooks') return <WebhookSettings {...webhooks} />;
  if (view.page === 'customer') {
    return (
      <SettingsCard>
        <EmptyState heading={t('notifications.customer.none')} description={t('notifications.customer.none.body')} />
      </SettingsCard>
    );
  }
  if (view.page === 'staff') {
    return view.overview ? <StaffNotifications handle={handle} overview={view.overview} canManage={canManageSettings} onGo={onGo} /> : null;
  }
  return (
    <>
      {view.canRead && profile ? <StoreEmail
        handle={handle}
        profile={profile}
        canManage={canManageSettings}
        main={view.overview?.mainRecipient ?? null}
      /> : null}
      {view.canRead ? (
        <SettingsCard>
          <SettingsRows>
            <SettingsRow
              icon="customers"
              href={settingsPaths.customerNotifications(handle)}
              onGo={onGo}
              name={t('notifications.customer')}
              line={t('notifications.customer.line')}
            />
            {view.overview ? (
              <SettingsRow
                icon="team"
                href={settingsPaths.staffNotifications(handle)}
                onGo={onGo}
                name={t('notifications.staff')}
                line={t('notifications.staff.line')}
              />
            ) : null}
          </SettingsRows>
        </SettingsCard>
      ) : null}
      {canManage ? (
        <SettingsCard>
          <SettingsRows>
            <SettingsRow
              icon="code"
              href={settingsPaths.webhooks(handle)}
              onGo={onGo}
              name={t('notifications.webhooks')}
              line={t('notifications.webhooks.line')}
            />
          </SettingsRows>
        </SettingsCard>
      ) : null}
    </>
  );
}

function StaffNotifications({ handle, overview, canManage, onGo }: {
  readonly handle: string;
  readonly overview: NotificationsDto;
  readonly canManage: boolean;
  onGo?(href: string): void;
}) {
  const t = useTranslate();
  const say = useRefusalText();
  const [refused, setRefused] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<NotificationPersonDto | null>(null);
  /** What was pressed, until the page has been read again. */
  const [asked, setAsked] = useState<{ readonly over: NotificationsDto; readonly enabled: boolean } | null>(null);
  const [pending, run] = useFormWork(setRefused);

  const work = (send: () => Promise<ContentResult<unknown>>, done: () => void) =>
    run(async () => {
      setRefused(null);
      const result = await send();
      if (!result.ok) return setRefused(say(result));
      done();
      toast(t('state.saved'));
    });
  const { mainRecipient, recipients, candidates, maxRecipients } = overview;
  const mayChoose = canManage && overview.mayChoose;
  const unconfirmed = <Badge tone="attention">{t('notifications.unconfirmed')}</Badge>;
  const nameOf = ({ name, email }: NotificationPersonDto) =>
    [name, email].filter(Boolean).join(' · ') || t('notifications.recipient.unnamed');

  return (
    <>
      {refused && !adding && !removing ? (
        <div role="alert"><Banner tone="critical" title={t('settings.saveFailed.title')}>{refused}</Banner></div>
      ) : null}
      {canManage && mayChoose ? null : (
        <Banner tone="info">{t(canManage ? 'partner.error.storeEmail' : 'settings.general.readOnly')}</Banner>
      )}
      <SettingsCard>
        <SettingsRows>
          {overview.notifications.map(({ name, enabled, changed }) => {
            const title = t(`notifications.name.${name}`);
            const on = asked?.over === overview ? asked.enabled : enabled;
            return (
              <SettingsRow
                key={name}
                href={storePaths.emailTemplate(handle, name)}
                onGo={onGo}
                name={title}
                line={t(`notifications.when.${name}`)}
                end={changed ? <Badge>{t('notifications.changed')}</Badge> : undefined}
                control={enabled === null || on === null ? undefined : (
                  <Switch
                    label={title}
                    checked={on}
                    disabled={!mayChoose || pending}
                    onChange={(next) => work(() => switchNotification(handle, name, next), () => setAsked({ over: overview, enabled: next }))}
                  />
                )}
              />
            );
          })}
        </SettingsRows>
      </SettingsCard>

      <SettingsCard
        title={t('notifications.recipients')}
        actions={mayChoose ? (
          <Button size="slim" icon="plus" disabled={pending || recipients.length >= maxRecipients} onClick={() => { setRefused(null); setAdding(true); }}>
            {t('notifications.recipient')}
          </Button>
        ) : undefined}
      >
        <SettingsRows>
          <SettingsRow
            icon="message"
            name={mainRecipient ? (mainRecipient.email ?? t('notifications.recipient.unnamed')) : t('notifications.recipient.nobody')}
            line={t(mainRecipient ? `notifications.recipient.${mainRecipient.from}` : 'notifications.recipient.nobody.line')}
            end={mainRecipient && !mainRecipient.confirmed ? unconfirmed : undefined}
          />
          {recipients.map((person) => (
            <SettingsRow
              key={person.userId}
              icon="message"
              name={nameOf(person)}
              line={t('notifications.recipient.colleague')}
              end={mayChoose || !person.confirmed ? <>
                {person.confirmed ? null : unconfirmed}
                {mayChoose ? <Menu
                  label={t('notifications.recipient.actions', { name: nameOf(person) })}
                  icon="more"
                  iconOnly
                  size="slim"
                  variant="tertiary"
                  align="end"
                  disabled={pending}
                  items={[{ content: t('notifications.recipient.remove'), icon: 'delete', destructive: true, onAction: () => { setRefused(null); setRemoving(person); } }]}
                /> : null}
              </> : undefined}
            />
          ))}
        </SettingsRows>
      </SettingsCard>

      {adding ? (
        <AddRecipient
          candidates={candidates}
          pending={pending}
          refused={refused}
          nameOf={nameOf}
          onAdd={(userId) => work(() => addRecipient(handle, userId), () => setAdding(false))}
          onClose={() => { setAdding(false); setRefused(null); }}
        />
      ) : null}
      {removing ? (
        <Modal
          open
          destructive
          title={t('notifications.recipient.remove.title')}
          onClose={() => { setRemoving(null); setRefused(null); }}
          primaryAction={{
            content: t('notifications.recipient.remove'),
            loading: pending,
            onAction: () => work(() => removeRecipient(handle, removing.userId), () => setRemoving(null)),
          }}
        >
          <BlockStack gap="300">
            {refused ? <div role="alert"><Banner tone="critical">{refused}</Banner></div> : null}
            <Text as="p" breakWord>{t('notifications.recipient.remove.body', { name: nameOf(removing) })}</Text>
          </BlockStack>
        </Modal>
      ) : null}
    </>
  );
}

function AddRecipient({ candidates, pending, refused, nameOf, onAdd, onClose }: {
  readonly candidates: readonly NotificationPersonDto[];
  readonly pending: boolean;
  readonly refused: string | null;
  nameOf(person: NotificationPersonDto): string;
  onAdd(userId: string): void;
  onClose(): void;
}) {
  const t = useTranslate();
  const [chosen, setChosen] = useState(candidates[0]?.userId ?? '');
  return (
    <Modal
      open
      title={t('notifications.recipient.add')}
      onClose={onClose}
      primaryAction={candidates.length > 0
        ? { content: t('notifications.recipient.add'), loading: pending, disabled: chosen === '', onAction: () => onAdd(chosen) }
        : undefined}
    >
      <BlockStack gap="300">
        {refused ? <div role="alert"><Banner tone="critical">{refused}</Banner></div> : null}
        {candidates.length > 0 ? (
          <Select
            label={t('notifications.recipient.person')}
            options={candidates.map((person) => ({ value: person.userId, label: nameOf(person) }))}
            value={chosen}
            onChange={setChosen}
            disabled={pending}
            helpText={t('notifications.recipient.who')}
          />
        ) : (
          <Text as="p">{t('notifications.recipient.none')}</Text>
        )}
      </BlockStack>
    </Modal>
  );
}
