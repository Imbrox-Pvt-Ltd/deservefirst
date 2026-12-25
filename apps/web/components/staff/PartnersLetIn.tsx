/**
 * Web · components/staff/PartnersLetIn.tsx
 * In the dialog that removes somebody: the partners they let into a store, and
 * what becomes of each. One they work for goes with them; the others stay, and
 * whoever removes this person is the one to look at them.
 * Layer: web.
 */

import { Banner, BlockStack, Text, useTranslate } from '@deservefirst/ui';

import type { StaffPersonDto } from '../../lib/staff-access';

export function PartnersLetIn({ person, storeId = null }: {
  readonly person: StaffPersonDto;
  /** The one store they lose. None: all of them. */
  readonly storeId?: string | null;
}) {
  const t = useTranslate();
  // With their only store they leave the organization.
  const all = storeId === null || person.stores.length <= 1;
  const partners = (person.partnersLetIn ?? []).filter((entry) => all || entry.storeId === storeId);
  const lines = (ends: boolean) => partners.filter((entry) => entry.ends === ends);
  if (partners.length === 0) return null;
  return (
    <BlockStack gap="300">
      {([true, false] as const).map((ends) => lines(ends).length === 0 ? null : (
        <Banner key={String(ends)} tone={ends ? 'info' : 'warning'} title={t(ends ? 'staff.partners.end' : 'staff.partners.stay')}>
          {ends ? null : <Text as="p">{t('staff.partners.stay.body')}</Text>}
          <ul>
            {lines(ends).map((entry) => (
              <li key={`${entry.partnerId} ${entry.storeId}`}>
                {t('staff.partners.line', { partner: entry.partnerName, store: entry.storeName })}
              </li>
            ))}
          </ul>
        </Banner>
      ))}
    </BlockStack>
  );
}
