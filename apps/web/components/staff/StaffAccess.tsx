'use client';

/**
 * Web · components/staff/StaffAccess.tsx
 * The people who work here, the ones invited, and the form that invites.
 *
 * One component for the store's Users page and the organisation's: they are the
 * same people and the same rules, and two copies would come to disagree about
 * who may do what. What the reader may hand out, and to whom, arrives decided
 * by the API; nothing here guesses at a permission.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  InlineStack,
  Link,
  Modal,
  SettingsCard,
  SettingsRow,
  SettingsRows,
  Text,
  TextField,
  toast,
  useTranslate,
} from '@deservefirst/ui';

import {
  inviteStaff,
  removeStaff,
  removeStaffFromStore,
  setStaffAccess,
  withdrawInvitation,
  type StaffResult,
} from '../../app/actions/staff';
import { resendInvitation } from '../../app/actions/staff-resend';
import {
  choiceIn,
  seenBy,
  peopleOf,
  roleLabel,
  roleLabels,
  type AccessChoiceDto,
  type AccessForm,
  type StaffInvitationDto,
  type StaffOverviewDto,
  type StaffPersonDto,
} from '../../lib/staff-access';
import { useUnsavedChanges } from '../platform/UnsavedGuard';
import { useStoreTime } from '../StoreTime';
import { AccessChooser, isComplete, startingChoice } from './AccessChooser';
import { PartnersLetIn } from './PartnersLetIn';

type Asking =
  | { readonly kind: 'access'; readonly person: StaffPersonDto }
  | { readonly kind: 'remove'; readonly person: StaffPersonDto }
  | {
      readonly kind: 'removeStore';
      readonly person: StaffPersonDto;
      readonly store: StaffPersonDto['stores'][number];
    };

export function StaffAccess({
  overview,
  viewerId,
  storeId = null,
  part,
  personHref,
  personId = null,
  listHref,
  onGo,
}: {
  readonly overview: StaffOverviewDto;
  /** Whose session this is: nobody changes their own access. */
  readonly viewerId: string;
  /** The store being looked at. None on the organisation's own screen. */
  readonly storeId?: string | null;
  /** One half of it, where each has a page of its own. */
  readonly part?: 'people' | 'invite';
  /** Where each person has a page of their own; the list then only leads there. */
  readonly personHref?: (userId: string) => string;
  /** Whose page is open, instead of the list. */
  readonly personId?: string | null;
  /** Where that page leads back to. */
  readonly listHref?: string;
  onGo?(href: string): void;
}) {
  const t = useTranslate();
  const writeDate = useStoreTime();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const fresh = startingChoice(overview, storeId ? [storeId] : []);
  const [email, setEmail] = useState('');
  const [choice, setChoice] = useState<AccessForm>(fresh);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [access, setAccess] = useState<AccessForm>(fresh);
  const [refused, setRefused] = useState<StaffResult | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const run = (act: () => Promise<StaffResult>, said: string, after: () => void = () => {}) =>
    startTransition(async () => {
      setRefused(null);
      setDone(null);
      // The browser lost the answer. An invitation may have gone out all the same.
      const result = await act().catch((): StaffResult => ({ ok: false, error: 'error.notKnown' }));
      if (!result.ok) {
        setRefused(result);
        // What they were looking at may be why.
        router.refresh();
        return;
      }
      after();
      setAsking(null);
      setDone(said);
      router.refresh();
    });

  const nameOf = (person: { readonly name: string | null; readonly email: string }) =>
    person.name ?? person.email;

  /** Somebody's page is gone with them, so what was done is said on the list. */
  const leavePage = (said: string) => {
    if (personId === null || !listHref) return;
    toast(said);
    router.replace(listHref);
  };

  const askAccess = (person: StaffPersonDto) => {
    setRefused(null);
    setAccess(
      startingChoice(
        overview,
        person.stores.length > 0 ? person.stores.map((store) => store.id) : storeId ? [storeId] : [],
      ),
    );
    setAsking({ kind: 'access', person });
  };

  useUnsavedChanges(email.trim() !== '');

  const people = peopleOf(overview, storeId);
  const open = personId === null ? undefined : people.find((person) => person.userId === personId);
  const canGive = overview.roles.length > 0;
  const problem = refused?.error ? (
    <Banner tone="critical">{t(refused.error, refused.params)}</Banner>
  ) : null;

  const waiting = overview.invitations.map((invitation) => (
    <li key={invitation.membershipId} className="df-setrow">
    <InvitationRow
      invitation={invitation}
      date={writeDate(invitation.invitedAt)}
      disabled={pending}
      onWithdraw={
        canGive
          ? () =>
              run(
                () => withdrawInvitation(invitation.membershipId),
                t('staff.withdrawn', { email: invitation.email }),
              )
          : undefined
      }
      onResend={
        canGive
          ? (address) =>
              run(
                () => resendInvitation(invitation.membershipId, address),
                t('organization.invitations.sent.body', { email: address }),
              )
          : undefined
      }
    />
    </li>
  ));

  return (
    <BlockStack gap="600">
      {asking ? null : problem}
      {done ? (
        <Banner tone="success" onDismiss={() => setDone(null)}>
          {done}
        </Banner>
      ) : null}

      {open ? (
        <PersonPage
          person={open}
          mine={open.userId === viewerId}
          canGive={canGive}
          pending={pending}
          onAccess={() => askAccess(open)}
          onRemoveStore={(store) => {
            setRefused(null);
            setAsking({ kind: 'removeStore', person: open, store });
          }}
        />
      ) : null}

      {part === 'invite' || open ? null : (
      <SettingsCard title={part === 'people' ? undefined : t('organization.users.title')}>
        <SettingsRows>
          {people.map((person) => personHref ? (
            <SettingsRow
              key={person.userId}
              href={personHref(person.userId)}
              onGo={onGo}
              mark={nameOf(person)}
              name={nameOf(person)}
              line={person.name ? person.email : undefined}
              end={<PersonAccess person={person} storeId={storeId} />}
            />
          ) : (
            <li key={person.userId} className="df-setrow">
            <InlineStack align="space-between" blockAlign="start" gap="300">
              <BlockStack gap="50">
                <InlineStack gap="200" blockAlign="center">
                  <Text as="h3" variant="headingSm">
                    {nameOf(person)}
                  </Text>
                  {person.stores.length === 0 ? (
                    <Badge tone="attention">{t('staff.noStore')}</Badge>
                  ) : null}
                  {person.organizationRoles.length > 0 ? (
                    <Badge tone="info">{t('staff.wholeOrganization')}</Badge>
                  ) : null}
                </InlineStack>
                <Text as="p" tone="subdued" variant="bodySm">
                  {person.email}
                </Text>
                {person.userId === viewerId && person.name === null ? (
                  <Link url="/account">{t('cms.author.addYourName')}</Link>
                ) : null}
                {person.organizationRoles.length > 0 ? (
                  <Text as="p" variant="bodySm">
                    {roleLabels(t, person.organizationRoles)}
                  </Text>
                ) : null}
                {person.stores.length === 0 ? (
                  <Text as="p" tone="subdued" variant="bodySm">
                    {t('staff.noStore.help')}
                  </Text>
                ) : null}
                {person.stores.map((store) =>
                  // Somebody with the whole organisation has no role of their own per store.
                  store.roles.length === 0 && person.organizationRoles.length > 0 ? null : (
                    <InlineStack key={store.id} gap="200" blockAlign="center">
                      <Text as="span" variant="bodySm">
                        {t('staff.inStore', { store: store.name, role: roleLabels(t, store.roles) })}
                      </Text>
                      {store.canChange && person.organizationRoles.length === 0 ? (
                        <Button
                          size="slim"
                          disabled={pending}
                          accessibilityLabel={t('staff.removeStore.label', {
                            name: nameOf(person),
                            store: store.name,
                          })}
                          onClick={() => {
                            setRefused(null);
                            setAsking({ kind: 'removeStore', person, store });
                          }}
                        >
                          {t('staff.removeStore')}
                        </Button>
                      ) : null}
                    </InlineStack>
                  ),
                )}
              </BlockStack>
              {person.canChange && person.userId !== viewerId ? (
                <InlineStack gap="200">
                  {canGive ? (
                    <Button
                      size="slim"
                      disabled={pending}
                      accessibilityLabel={t('staff.actionFor', {
                        action: t(person.stores.length === 0 ? 'staff.give' : 'staff.change'),
                        name: nameOf(person),
                      })}
                      onClick={() => askAccess(person)}
                    >
                      {t(person.stores.length === 0 ? 'staff.give' : 'staff.change')}
                    </Button>
                  ) : null}
                  <Button
                    size="slim"
                    disabled={pending}
                    accessibilityLabel={t('staff.actionFor', {
                      action: t('organization.users.remove'),
                      name: nameOf(person),
                    })}
                    onClick={() => {
                      setRefused(null);
                      setAsking({ kind: 'remove', person });
                    }}
                  >
                    {t('organization.users.remove')}
                  </Button>
                </InlineStack>
              ) : null}
            </InlineStack>
            </li>
          ))}
          {part === 'people' ? waiting : null}
        </SettingsRows>
      </SettingsCard>
      )}

      {part === 'people' ? null : (
        <SettingsCard title={t('organization.invitations.title')} description={t('organization.invitations.description')}>
          {canGive ? (
            <BlockStack form gap="300">
              <TextField
                label={t('organization.invitations.email')}
                type="email"
                value={email}
                autoComplete="off"
                disabled={pending}
                onChange={setEmail}
              />
              <AccessChooser offer={overview} value={choice} disabled={pending} onChange={setChoice} />
              <div>
                <Button
                  submit
                  variant="primary"
                  loading={pending}
                  disabled={email.trim() === '' || !isComplete(overview, choice)}
                  onClick={() =>
                    run(
                      () => inviteStaff(email, choiceIn(overview, choice)),
                      // The address is what can be mistyped and waited on for days.
                      t('organization.invitations.sent.body', { email: email.trim() }),
                      () => {
                        setEmail('');
                        setChoice(fresh);
                      },
                    )
                  }
                >
                  {t('organization.invitations.send')}
                </Button>
              </div>
            </BlockStack>
          ) : (
            <Text as="p" tone="subdued">
              {t('organization.invitations.cannot')}
            </Text>
          )}

          {part === 'invite' ? null : overview.invitations.length === 0 ? (
            <Text as="p" tone="subdued">
              {t('organization.invitations.empty')}
            </Text>
          ) : (
            <SettingsRows>{waiting}</SettingsRows>
          )}
        </SettingsCard>
      )}

      <Modal
        open={asking?.kind === 'access'}
        title={asking ? t('staff.access.title', { name: nameOf(asking.person) }) : ''}
        onClose={() => setAsking(null)}
        primaryAction={{
          content: t('staff.access.save'),
          loading: pending,
          disabled: pending || !isComplete(overview, access),
          onAction: () => {
            if (!asking) return;
            const { person } = asking;
            const sent = choiceIn(overview, access, person.stores);
            const lost = person.stores.filter((store) => sent.leaveStoreIds?.includes(store.id));
            const name = nameOf(person);
            run(
              () =>
                setStaffAccess(person.userId, {
                  ...sent,
                  seen: seenBy(overview, person),
                }),
              lost.length > 0
                ? t('staff.access.savedLost', { name, stores: lost.map((store) => store.name).join(', ') })
                : t('staff.access.saved', { name }),
            );
          },
        }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setAsking(null) }}
      >
        <BlockStack gap="300">
          {problem}
          <Text as="p">
            {t(
              asking && asking.person.organizationRoles.length > 0
                ? 'staff.access.replacesOrganization'
                : 'staff.access.replaces',
            )}
          </Text>
          <AccessChooser
            offer={overview}
            value={access}
            held={asking?.person.stores}
            disabled={pending}
            onChange={setAccess}
          />
          {asking?.kind === 'access' ? (
            <NoStoreLeft
              person={asking.person}
              choice={choiceIn(overview, access, asking.person.stores)}
              onRemove={(store) =>
                setAsking(
                  store
                    ? { kind: 'removeStore', person: asking.person, store }
                    : { kind: 'remove', person: asking.person },
                )
              }
            />
          ) : null}
        </BlockStack>
      </Modal>

      <Modal
        open={asking?.kind === 'remove' || asking?.kind === 'removeStore'}
        destructive
        title={
          asking?.kind === 'removeStore'
            ? t('staff.removeStore.title', { name: nameOf(asking.person), store: asking.store.name })
            : asking
              ? t('staff.remove.title', { name: nameOf(asking.person) })
              : ''
        }
        onClose={() => setAsking(null)}
        primaryAction={{
          content: t('organization.users.remove'),
          loading: pending,
          disabled: pending,
          onAction: () => {
            if (asking?.kind === 'removeStore') {
              const { person, store } = asking;
              const said = t('staff.removeStore.done', { name: nameOf(person), store: store.name });
              run(
                () => removeStaffFromStore(person.userId, store.id),
                said,
                // One of several stores leaves them in this list, and on their page.
                store.id === storeId && person.stores.length > 1 ? () => leavePage(said) : undefined,
              );
            } else if (asking?.kind === 'remove') {
              const { person } = asking;
              const said = t('organization.users.removed.body', { name: nameOf(person) });
              run(() => removeStaff(person.userId), said, () => leavePage(said));
            }
          },
        }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setAsking(null) }}
      >
        <BlockStack gap="300">
          {problem}
          <Text as="p">
            {t(asking?.kind === 'removeStore' ? 'staff.removeStore.body' : 'staff.remove.body')}
          </Text>
          {asking?.kind === 'removeStore' ? <PartnersLetIn person={asking.person} storeId={asking.store.id} /> : null}
          {asking?.kind === 'remove' ? <PartnersLetIn person={asking.person} /> : null}
        </BlockStack>
      </Modal>
    </BlockStack>
  );
}

/** At the end of somebody's row: what they are, here or everywhere. */
function PersonAccess({ person, storeId }: { readonly person: StaffPersonDto; readonly storeId: string | null }) {
  const t = useTranslate();
  if (person.organizationRoles.length > 0) return <span>{roleLabels(t, person.organizationRoles)}</span>;
  if (person.stores.length === 0) return <Badge tone="attention">{t('staff.noStore')}</Badge>;
  const here = person.stores.find((store) => store.id === storeId) ?? person.stores[0]!;
  return <span>{roleLabels(t, here.roles)}</span>;
}

/** One person: who they are, and everything they were given, to change or take away. */
function PersonPage({
  person,
  mine,
  canGive,
  pending,
  onAccess,
  onRemoveStore,
}: {
  readonly person: StaffPersonDto;
  /** The reader's own page: nobody changes their own access. */
  readonly mine: boolean;
  readonly canGive: boolean;
  readonly pending: boolean;
  onAccess(): void;
  onRemoveStore(store: StaffPersonDto['stores'][number]): void;
}) {
  const t = useTranslate();
  const name = person.name ?? person.email;
  const everywhere = person.organizationRoles.length > 0;
  const may = person.canChange && !mine;
  const none = person.stores.length === 0;

  return (
    <>
      <SettingsCard>
        <SettingsRows>
          <SettingsRow
            mark={name}
            name={name}
            line={person.name ? person.email : undefined}
            end={mine ? <Link url="/account">{t(person.name ? 'staff.person.account' : 'cms.author.addYourName')}</Link> : undefined}
          />
        </SettingsRows>
      </SettingsCard>

      <SettingsCard title={t('staff.person.signIn')}>
        <SettingsRows>
          <SettingsRow
            icon="privacy"
            name={t(person.secondStep ? 'staff.person.signIn.two' : 'staff.person.signIn.one')}
            line={t(person.secondStep
              ? 'staff.person.signIn.two.help'
              : mine ? 'staff.person.signIn.own.help' : 'staff.person.signIn.one.help')}
            end={mine ? <Link url="/account/security">{t('staff.person.signIn.yours')}</Link> : undefined}
          />
        </SettingsRows>
      </SettingsCard>

      <SettingsCard
        title={t('organization.roles.title')}
        description={t(mine ? 'staff.person.own' : 'staff.person.roles')}
        actions={
          may && canGive ? (
            <Button disabled={pending} onClick={onAccess}>{t(none ? 'staff.give' : 'staff.change')}</Button>
          ) : undefined
        }
      >
        {none && !everywhere ? <Text as="p" tone="subdued">{t('staff.noStore.help')}</Text> : (
          <SettingsRows>
            {everywhere ? (
              <SettingsRow name={roleLabels(t, person.organizationRoles)} line={t('staff.wholeOrganization')} />
            ) : null}
            {person.stores.map((store) =>
              // Somebody with the whole organisation has no role of their own per store.
              store.roles.length === 0 && everywhere ? null : (
                <SettingsRow
                  key={store.id}
                  name={roleLabels(t, store.roles)}
                  line={store.name}
                  end={
                    store.canChange && !everywhere && !mine ? (
                      <Button
                        size="slim"
                        disabled={pending}
                        accessibilityLabel={t('staff.removeStore.label', { name, store: store.name })}
                        onClick={() => onRemoveStore(store)}
                      >
                        {t('staff.removeStore')}
                      </Button>
                    ) : undefined
                  }
                />
              ),
            )}
          </SettingsRows>
        )}
      </SettingsCard>
    </>
  );
}

/**
 * No store ticked is nothing this dialog can save. Taking everything away is
 * "Remove", which says what it does before it does it.
 */
function NoStoreLeft({
  person,
  choice,
  onRemove,
}: {
  readonly person: StaffPersonDto;
  readonly choice: AccessChoiceDto;
  /** One store, or none for the whole person. */
  onRemove(store?: StaffPersonDto['stores'][number]): void;
}) {
  const t = useTranslate();
  const { leaveStoreIds = [] } = choice;
  if (choice.wholeOrganization || choice.storeIds.length > 0 || leaveStoreIds.length === 0) return null;
  const everything = leaveStoreIds.length === person.stores.length;
  const name = person.name ?? person.email;

  return (
    <Banner tone="warning">
      <BlockStack gap="200">
        <Text as="p">{t(everything ? 'staff.access.none' : 'staff.access.noneButKept')}</Text>
        <InlineStack gap="200">
          {everything ? (
            <Button size="slim" onClick={() => onRemove()}>
              {t('staff.actionFor', { action: t('organization.users.remove'), name })}
            </Button>
          ) : (
            person.stores
              .filter((store) => leaveStoreIds.includes(store.id))
              .map((store) => (
                <Button key={store.id} size="slim" onClick={() => onRemove(store)}>
                  {t('staff.removeStore.label', { name, store: store.name })}
                </Button>
              ))
          )}
        </InlineStack>
      </BlockStack>
    </Banner>
  );
}

function InvitationRow({
  invitation,
  date,
  disabled,
  onWithdraw,
  onResend,
}: {
  readonly invitation: StaffInvitationDto;
  readonly date: string;
  readonly disabled: boolean;
  readonly onWithdraw?: () => void;
  readonly onResend?: (email: string) => void;
}) {
  const t = useTranslate();
  const [email, setEmail] = useState(invitation.email);
  const waiting = invitation.status === 'pending';
  const undelivered = invitation.status === 'undelivered';
  const facts = [
    invitation.roleName
      ? roleLabel(t, { name: invitation.roleName, preset: invitation.rolePreset, system: invitation.roleSystem })
      : null,
    invitation.wholeOrganization
      ? t('staff.wholeOrganization')
      : invitation.storeNames.join(', ') || null,
    invitation.invitedByName
      ? t('organization.invitations.invitedBy', { name: invitation.invitedByName })
      : null,
    date,
  ].filter(Boolean);

  const row = (
    <InlineStack gap="200" blockAlign="center">
      <Text as="span" fontWeight="medium">
        {invitation.email}
      </Text>
      <Badge tone={undelivered ? 'critical' : waiting ? 'attention' : undefined}>
        {t(
          undelivered
            ? 'organization.invitations.undelivered'
            : waiting
              ? 'organization.invitations.invited'
              : 'organization.invitations.withdrawn',
        )}
      </Badge>
      <Text as="span" tone="subdued" variant="bodySm">
        {facts.join(' · ')}
      </Text>
      {(waiting || undelivered) && onWithdraw ? (
        <Button
          size="slim"
          disabled={disabled}
          accessibilityLabel={t('staff.actionFor', {
            action: t('organization.invitations.withdraw'),
            name: invitation.email,
          })}
          onClick={onWithdraw}
        >
          {t('organization.invitations.withdraw')}
        </Button>
      ) : null}
    </InlineStack>
  );
  if (!undelivered) return row;

  return (
    <BlockStack gap="200">
      {row}
      <Text as="p" variant="bodySm">
        {t('organization.invitations.undelivered.body', { email: invitation.email })}
      </Text>
      {onResend ? (
        <BlockStack form>
          <InlineStack gap="200" blockAlign="end">
            <div style={{ flex: '1 1 260px', maxWidth: 420 }}>
              <TextField
                label={t('organization.invitations.email')}
                type="email"
                value={email}
                autoComplete="off"
                disabled={disabled}
                onChange={setEmail}
              />
            </div>
            <Button submit size="slim" disabled={disabled || email.trim() === ''} onClick={() => onResend(email.trim())}>
              {t('organization.invitations.correct')}
            </Button>
          </InlineStack>
        </BlockStack>
      ) : null}
    </BlockStack>
  );
}
