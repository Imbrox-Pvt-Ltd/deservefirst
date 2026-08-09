/**
 * UI · i18n/en.ts
 * The base catalogue. Every chain ends here, so this one is never partial.
 *
 * Only the strings this batch touched are here. Migrating the whole admin in
 * one go would be a diff nobody could review against a screen — the rule that
 * matters (§4.9.1) is that touched copy moves, and that is what this holds.
 * The rest stays as recorded debt until its own batch touches it.
 * Layer: ui.
 */

import type { Catalogue } from './translate';

export const EN: Catalogue = {
  // Lists — shared chrome
  'list.empty': 'No {plural} yet.',
  'list.empty.filtered': 'No {plural} match these filters.',
  'list.filters.clear': 'Clear filters',

  // Orders
  'orders.filters.payment': 'Payment status',
  'orders.filters.payment.paid': 'Paid',
  'orders.filters.payment.pending': 'Pending',
  'orders.filters.payment.unpaid': 'Unpaid',
  'orders.filters.payment.failed': 'Failed',
  'orders.filters.fulfilment': 'Fulfilment status',
  'orders.filters.fulfilment.unfulfilled': 'Unfulfilled',
  'orders.filters.fulfilment.partial': 'Partially fulfilled',
  'orders.filters.fulfilment.fulfilled': 'Fulfilled',
  'orders.filters.fulfilment.cancelled': 'Cancelled',

  // Organization — people
  'organization.users.remove': 'Remove',
  'organization.users.removed.title': 'Removed',
  'organization.users.removed.body':
    '{name} no longer has access, and any session they had open has ended.',
  'organization.users.remove.failed': 'Could not remove that person.',
};
