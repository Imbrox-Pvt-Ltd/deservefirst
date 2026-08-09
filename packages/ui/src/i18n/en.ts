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
  'list.search': 'Search {plural}',
  'list.filters.add': 'Add filter…',
  'list.filters.clearAll': 'Clear all',

  // Orders — the built-in views. Named as keys so the tabs translate; a saved
  // view a merchant names themselves passes through `t()` unchanged.
  'orders.views.all': 'All',
  'orders.views.unfulfilled': 'Unfulfilled',
  'orders.views.unpaid': 'Unpaid',
  'orders.views.pending': 'Payment pending',
  'list.empty.search.title': 'No {plural} found',
  'list.empty.search.description': 'Try changing the filters or search term',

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

  // Orders — the screen itself
  'orders.title': 'Orders',
  'orders.singular': 'order',
  'orders.plural': 'orders',
  'orders.column.reference': 'Order',
  'orders.column.date': 'Date',
  'orders.column.customer': 'Customer',
  'orders.column.total': 'Total',
  'orders.column.payment': 'Payment',
  'orders.column.fulfilment': 'Fulfilment',
  'orders.payment.paid': 'Paid',
  'orders.payment.pending': 'Payment pending',
  'orders.payment.unpaid': 'Unpaid',
  'orders.payment.failed': 'Payment failed',
  'orders.fulfilment.fulfilled': 'Fulfilled',
  'orders.fulfilment.partial': 'Partially fulfilled',
  'orders.fulfilment.unfulfilled': 'Unfulfilled',
  'orders.fulfilment.cancelled': 'Cancelled',
  /** No customer address on the row — an em dash, not a missing value. */
  'orders.column.empty': '—',

  // Organization — people
  'organization.users.remove': 'Remove',
  'organization.users.removed.title': 'Removed',
  'organization.users.removed.body':
    '{name} no longer has access, and any session they had open has ended.',
  'organization.users.remove.failed': 'Could not remove that person.',

  // Products — the whole screen
  'products.title': 'Products',
  'products.singular': 'product',
  'products.plural': 'products',
  'products.add': 'Add product',
  'products.column.product': 'Product',
  'products.column.status': 'Status',
  'products.column.price': 'Price',
  'products.filters.status': 'Status',
  'products.filters.type': 'Product type',
  'products.filters.vendor': 'Vendor',
  'products.status.active': 'Active',
  'products.status.draft': 'Draft',
  'products.status.archived': 'Archived',
  'products.views.all': 'All',
  'products.views.active': 'Active',
  'products.views.draft': 'Drafts',
  'products.views.archived': 'Archived',
  'products.archive.action': 'Archive',
  'products.archive.pending': 'Archiving…',
  'products.archive.cancel': 'Cancel',
  'products.archive.title.one': 'Archive this product?',
  'products.archive.title.many': 'Archive {count} products?',
  'products.archive.body.one':
    'An archived product is hidden from the storefront. It stays in the Archived view, and its status can be changed back.',
  'products.archive.body.many':
    'Archived products are hidden from the storefront. They stay in the Archived view, and their status can be changed back.',
  'products.archive.failed': 'Could not archive.',
  'products.archive.partial': 'Archived {done} of {total}. {detail}',
  'products.archive.rest': 'The rest were not archived.',

  // Organization — roles
  'organization.roles.title': 'Roles',
  'organization.roles.description':
    'What a colleague can do. Built-in roles cannot be changed; write your own for anything narrower.',
  'organization.roles.builtIn': 'Built in',
  'organization.roles.summary': '{permissions} permissions · {people} holding it',
  'organization.roles.name': 'Role name',
  'organization.roles.choose': 'Choose what this role can do.',
  'organization.roles.notYours': 'you do not have this yourself',
  'organization.roles.create': 'Create role',
  'organization.roles.delete': 'Delete',
  'organization.roles.edit': 'Edit',
  'organization.roles.cancelEdit': 'Cancel',
  'organization.roles.save': 'Save role',
  'organization.roles.editing': 'Editing an existing role. Saving replaces what it can do.',
  'organization.roles.failed': 'Could not save that role.',
};
