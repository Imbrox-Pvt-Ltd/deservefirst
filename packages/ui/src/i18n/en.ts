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
  'products.archive.failed.title': 'Could not archive',
  'products.archive.partial': 'Archived {done} of {total}. {detail}',
  'products.archive.rest': 'The rest were not archived.',

  // Organization — the whole screen
  'organization.title': 'Organization',
  'organization.subtitle': 'The business these stores trade under',
  'organization.error.title': 'That did not save',
  'organization.name': 'Organization name',
  'organization.name.help': 'What staff see above every store in this organisation.',
  'organization.readOnly': 'Your seat can see this but not change it.',
  'organization.save': 'Save',
  'organization.counts.stores.one': '1 store',
  'organization.counts.stores.many': '{count} stores',
  'organization.counts.people.one': '1 person',
  'organization.counts.people.many': '{count} people',
  'organization.rename.failed': 'Could not rename this organisation.',
  'organization.entities.description':
    'The legal companies this organisation trades as. A store belongs to one of them, which is what decides who invoices a customer and where tax is owed.',
  'organization.entities.failed': 'Could not add that company.',
  'organization.invitations.failed': 'Could not send that invitation.',
  'organization.invitations.withdraw.failed': 'Could not withdraw that invitation.',
  'organization.failed': 'That did not work.',

  'organization.entities.title': 'Business entities',
  'organization.entities.empty': 'No entities recorded. Stores here are not attached to a legal company yet.',
  'organization.entities.add': 'Add a company',
  'organization.entities.save': 'Add company',
  'organization.entities.cancel': 'Cancel',
  'organization.entities.name': 'Company name',
  'organization.entities.country': 'Registered in',
  'organization.entities.type': 'Company type',
  'organization.entities.type.help': 'Optional — Corporation, GmbH, Private company.',
  'organization.entities.tax': 'Tax registration',
  'organization.entities.tax.help': 'Optional. A company that has not registered yet is a real state.',
  'organization.entities.taxOnFile': 'Tax ID on file',
  'organization.entities.invoiceHelp': 'What appears on invoices.',
  'organization.entities.archived': 'Archived',
  'organization.entities.archive': 'Archive',
  'organization.entities.restore': 'Restore',

  'organization.stores.title': 'Stores',
  'organization.users.title': 'Users',
  'organization.users.description':
    'Everyone with a seat in this organisation. Somebody with access to three stores is one person here, not three rows.',
  'organization.users.empty': 'Nobody holds a seat in this organisation yet.',
  'organization.users.hidden': 'Your seat cannot see who else has access.',
  'organization.users.noRole': 'No role',
  'organization.users.stores.one': '1 store',
  'organization.users.stores.many': '{count} stores',

  'organization.invitations.title': 'Invitations',
  'organization.invitations.description':
    'An invitation emails a link. Nobody gains access until they follow it — until then they are listed here and can be withdrawn.',
  'organization.invitations.empty': 'No invitations are outstanding.',
  'organization.invitations.email': 'Email address',
  'organization.invitations.role': 'Can act as',
  'organization.invitations.send': 'Send invitation',
  'organization.invitations.sent.title': 'Invitation sent',
  'organization.invitations.sent.body':
    'We emailed {email}. They will appear as a colleague once they accept.',
  'organization.invitations.cannot': 'Your seat cannot invite people.',
  'organization.invitations.noRoles':
    'This organisation has no roles to give, so there is nothing to invite somebody to yet.',
  'organization.invitations.oneRole':
    'This organisation has one role, and it can manage the organisation. Until narrower roles exist, anyone you invite can do everything you can.',
  'organization.invitations.invited': 'Invited',
  'organization.invitations.withdrawn': 'Withdrawn',
  'organization.invitations.withdraw': 'Withdraw',
  'organization.invitations.invitedBy': 'invited by {name}',

  'organization.missing.title': 'What is not here yet',
  'organization.missing.body':
    'The organisation security policy — session length, two-factor requirements, IP rules — is not part of this install.',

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
