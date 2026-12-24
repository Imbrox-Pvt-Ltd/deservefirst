'use client';

/**
 * Web · components/staff/AccessChooser.tsx
 * What somebody will be able to do, and where.
 *
 * A role that works inside stores asks which. One that reaches the whole
 * organisation asks for that to be confirmed instead, in words, because it is
 * the one choice here that hands over every store, those opened later included.
 * Layer: web.
 */

import { Banner, BlockStack, Button, Checkbox, Select, Text, useTranslate } from '@deservefirst/ui';

import {
  choiceIn,
  roleLabel,
  roleLabels,
  storesFor,
  type AccessForm,
  type StaffOverviewDto,
  type StaffPersonDto,
} from '../../lib/staff-access';

type Offer = Pick<StaffOverviewDto, 'roles' | 'stores'>;

/** Nothing chosen but the store being looked at, when there is one. */
export const startingChoice = (offer: Offer, storeIds: readonly string[]): AccessForm => ({
  roleId: '',
  keepStoreIds: [],
  storeIds: storeIds.filter((id) => offer.stores.some((store) => store.id === id)),
  wholeOrganization: false,
});

/** Whether it can be sent: a role, and either stores or the confirmed organisation. */
export const isComplete = (offer: Offer, form: AccessForm): boolean => {
  const role = offer.roles.find((entry) => entry.id === form.roleId);
  if (!role) return false;
  return role.wholeOrganization ? form.wholeOrganization : choiceIn(offer, form).storeIds.length > 0;
};

export function AccessChooser({
  offer,
  value,
  held = [],
  disabled,
  onChange,
}: {
  readonly offer: Offer;
  readonly value: AccessForm;
  /** The stores this person has now. None for somebody being invited. */
  readonly held?: StaffPersonDto['stores'];
  readonly disabled?: boolean;
  onChange(next: AccessForm): void;
}) {
  const t = useTranslate();
  const role = offer.roles.find((entry) => entry.id === value.roleId);
  const stores = storesFor(offer, value.roleId);
  const explained = role?.preset ? t(`staff.role.${role.preset}.help`) : undefined;
  const all = stores.length > 0 && stores.every((store) => value.storeIds.includes(store.id));

  const choose = (roleId: string) => onChange({ ...value, roleId, wholeOrganization: false });
  const without = (ids: readonly string[], id: string) => ids.filter((entry) => entry !== id);

  return (
    <BlockStack gap="300">
      <Select
        label={t('organization.invitations.role')}
        options={[
          { value: '', label: t('staff.access.chooseRole') },
          ...offer.roles.map((entry) => ({
            value: entry.id,
            label: entry.wholeOrganization
              ? t('staff.access.organizationRole', { role: roleLabel(t, entry) })
              : roleLabel(t, entry),
          })),
        ]}
        value={value.roleId}
        disabled={disabled}
        helpText={explained}
        onChange={choose}
      />

      {role?.wholeOrganization ? (
        <Banner tone="warning" title={t('staff.access.organization.title')}>
          <BlockStack gap="200">
            <Text as="p">{t('staff.access.organization.body')}</Text>
            <Checkbox
              label={t('staff.access.organization.confirm')}
              checked={value.wholeOrganization}
              disabled={disabled}
              onChange={(wholeOrganization) => onChange({ ...value, wholeOrganization })}
            />
          </BlockStack>
        </Banner>
      ) : (
        <BlockStack gap="200">
          <Text as="p" fontWeight="medium">
            {t('staff.access.stores')}
          </Text>
          {stores.map((store) => {
            const now = held.find((entry) => entry.id === store.id);
            const roles = now && now.roles.length > 0 ? roleLabels(t, now.roles) : null;
            const ticked = value.storeIds.includes(store.id);
            const kept = value.keepStoreIds.includes(store.id);
            return (
              <BlockStack key={store.id} gap="100">
                <Checkbox
                  label={store.name}
                  checked={ticked}
                  disabled={disabled}
                  helpText={
                    !now || kept
                      ? undefined
                      : !ticked
                        ? t('staff.access.loses')
                        : roles
                          ? t('staff.access.now', { roles })
                          : undefined
                  }
                  onChange={(checked) =>
                    onChange({
                      ...value,
                      keepStoreIds: without(value.keepStoreIds, store.id),
                      storeIds: checked ? [...value.storeIds, store.id] : without(value.storeIds, store.id),
                    })
                  }
                />
                {roles && !ticked ? (
                  <Checkbox
                    label={t('staff.access.keep', { store: store.name, roles })}
                    checked={kept}
                    disabled={disabled}
                    onChange={(checked) =>
                      onChange({
                        ...value,
                        keepStoreIds: checked ? [...value.keepStoreIds, store.id] : without(value.keepStoreIds, store.id),
                      })
                    }
                  />
                ) : null}
              </BlockStack>
            );
          })}
          {stores.length > 1 ? (
            <div>
              <Button
                size="slim"
                disabled={disabled || all}
                onClick={() => onChange({ ...value, storeIds: stores.map((store) => store.id) })}
              >
                {t('staff.access.allStores')}
              </Button>
            </div>
          ) : null}
          <Text as="p" tone="subdued" variant="bodySm">
            {t(held.length > 0 ? 'staff.access.stores.change' : 'staff.access.stores.help')}
          </Text>
        </BlockStack>
      )}
    </BlockStack>
  );
}
