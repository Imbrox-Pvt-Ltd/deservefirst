/**
 * UI · i18n/fr.ts
 * A deliberately PARTIAL second locale.
 *
 * It exists to prove the fallback chain with something real rather than with a
 * test double: a French admin gets French where French exists and the English
 * sentence everywhere else, and no screen shows a blank or a raw key. It is not
 * a claim that this admin is translated into French — that is a content job,
 * not an engineering one, and the gap register says so.
 * Layer: ui.
 */

import type { Catalogue } from './translate';

export const FR: Catalogue = {
  'list.filters.clear': 'Effacer les filtres',
  'orders.filters.payment': 'Statut du paiement',
  'orders.filters.payment.paid': 'Payée',
  'organization.users.remove': 'Retirer',
};
