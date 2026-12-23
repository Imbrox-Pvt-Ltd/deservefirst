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

import { roleLabel, type AccessChoiceDto, type StaffOverviewDto } from '../../lib/staff-access';

type Offer = Pick<StaffOverviewDto, 'roles' | 'stores'>;

/** Nothing chosen but the store being looked at, when there is one. */
export const startingChoice = (offer: Offer, storeIds: readonly string[]): AccessChoiceDto => ({
  roleId: '',
  storeIds: storeIds.filter((id) => offer.stores.some((store) => store.id === id)),
  wholeOrganization: false,
});

/** Whether it can be sent: a role, and either stores or the confirmed organisation. */
export const isComplete = (offer: Offer, choice: AccessChoiceDto): boolean => {
  const role = offer.roles.find((entry) => entry.id === choice.roleId);
  if (!role) return false;
  return role.wholeOrganization ? choice.wholeOrganization : choice.storeIds.length > 0;
};

export function AccessChooser({
  offer,
  value,
  disabled,
  onChange,
}: {
  readonly offer: Offer;
  readonly value: AccessChoiceDto;
  readonly disabled?: boolean;
  onChange(next: AccessChoiceDto): void;
}) {
  const t = useTranslate();
  const role = offer.roles.find((entry) => entry.id === value.roleId);
  const stores = role ? offer.stores.filter((store) => role.storeIds.includes(store.id)) : offer.stores;
  const explained = role?.preset ? t(`staff.role.${role.preset}.help`) : undefined;
  const all = stores.length > 0 && stores.every((store) => value.storeIds.includes(store.id));

  const choose = (roleId: string) => {
    const next = offer.roles.find((entry) => entry.id === roleId);
    onChange({
      roleId,
      storeIds: next ? value.storeIds.filter((id) => next.storeIds.includes(id)) : value.storeIds,
      wholeOrganization: false,
    });
  };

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
          {stores.map((store) => (
            <Checkbox
              key={store.id}
              label={store.name}
              checked={value.storeIds.includes(store.id)}
              disabled={disabled}
              onChange={(checked) =>
                onChange({
                  ...value,
                  storeIds: checked
                    ? [...value.storeIds, store.id]
                    : value.storeIds.filter((id) => id !== store.id),
                })
              }
            />
          ))}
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
            {t('staff.access.stores.help')}
          </Text>
        </BlockStack>
      )}
    </BlockStack>
  );
}
