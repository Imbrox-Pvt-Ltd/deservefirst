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
  'list.empty.description': 'Your {plural} will show here.',
  'list.empty.filtered': 'No {plural} match these filters.',
  'list.filters.clear': 'Clear filters',
  'list.search': 'Search {plural}',
  'list.filters.add': 'Add filter…',
  'list.filters.clearAll': 'Clear all',
  'list.selected.all': 'All {count} {plural} selected',
  'list.selected.one': '{count} selected',
  'list.selected.some': '{count} selected',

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
  'organization.users.removed.body':
    '{name} no longer has access, and any session they had open has ended.',

  // Products — the whole screen
  'products.title': 'Products',
  'products.singular': 'product',
  'products.plural': 'products',
  'products.import': 'Import',
  'products.import.title': 'Import products',
  'products.import.subtitle': 'Bring a catalogue in from a file, one row at a time',
  'products.import.file': 'The file',
  'products.import.help':
    'A CSV exported from your old store. Every row is judged on its own — a bad row is refused and named, the rest still import.',
  'products.import.choose': 'Choose a file',
  'products.import.contents': 'File contents',
  'products.import.columns':
    'Understood: title, description, price, vendor, product type, status, tags, collections, an old URL to keep working, Image Src, and Option/Variant columns — rows sharing a handle become one product with its variants. Other columns are listed after the import rather than dropped quietly.',
  'products.import.metafields.undefined': 'Custom fields this store has no definition for',
  'products.import.run': 'Import',
  'products.import.failed': 'That file could not be imported',
  'products.import.done.all': 'Everything imported',
  'products.import.done.partial': 'Imported, with rows to fix',
  'products.import.drafts': 'Imported products are drafts unless the file said active — nothing goes live unseen.',
  'products.import.image.failed': 'The image did not come across',
  'products.import.ignored': 'Columns this import does not read',
  'products.import.collections.missing': 'Collections this store does not have',
  'products.import.created': 'Created',
  'products.import.refused': 'Refused',
  'products.import.variant': 'Variant',
  'products.import.variants.unpriced': 'Combinations the file did not price',
  'products.import.view': 'View products',
  'import.tooLarge': 'That file is over 1 MB, the most one import can take. Split it into smaller files and import them one after another.',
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

  // Customers
  'customers.title': 'Customers',
  'customers.singular': 'customer',
  'customers.plural': 'customers',
  'customers.add': 'Add customer',
  'customers.column.name': 'Customer name',
  'customers.column.consent': 'Email subscription',
  'customers.column.orders': 'Orders',
  'customers.column.spent': 'Amount spent',
  'customers.column.status': 'Account status',
  // Shown instead of an email or a phone number when the record has neither —
  // a FALLBACK, which is the shape a sweep for `subtitle="…"` never sees.
  'customers.noContact': 'No contact details',
  'customers.views.all': 'All',
  'customers.views.subscribed': 'Email subscribers',
  'customers.views.active': 'With accounts',
  'customers.filters.status': 'Account status',
  'customers.filters.consent': 'Email subscription',
  'customers.status.active': 'Active',
  'customers.status.invited': 'Invited',
  'customers.status.declined': 'Declined',
  'customers.status.disabled': 'Disabled',
  'customers.consent.subscribed': 'Subscribed',
  // `notSubscribed`, not `no`: the wire sends `not-subscribed`, and the filter
  // chip and the table cell now resolve the SAME key, so they cannot drift
  // apart the way `on-hold`/`On hold` did (**B82-019**).
  'customers.consent.notSubscribed': 'Not subscribed',
  'customers.consent.pending': 'Pending',
  'customers.consent.unknown': 'Unknown',

  /**
   * The segment builder (**B82-038**).
   *
   * Two of its six fields are absent from this block on purpose: `Email
   * subscription` and `Account status` resolve `customers.filters.consent` and
   * `customers.filters.status`, which the customer list's own filter chips
   * already hold. Reusing them changed one word of English — the select read
   * `Account state` and the chip beside it on the next screen read `Account
   * status` — and that disagreement about what one stored field is called is
   * the drift the list pack closed between a badge and a chip.
   */
  'segment.field.name': 'Name',
  'segment.field.countryCode': 'Country',
  'segment.field.ordersCount': 'Number of orders',
  'segment.field.totalSpent': 'Total spent',
  'segment.field.tag': 'Tag',
  'segment.operator.equals': 'is',
  'segment.operator.notEquals': 'is not',
  'segment.operator.greaterThan': 'is more than',
  'segment.operator.lessThan': 'is less than',
  'segment.match.label': 'Customers must match',
  'segment.match.all': 'all of these conditions',
  'segment.match.any': 'any of these conditions',
  'segment.conditions': 'Conditions',
  'segment.condition.add': 'Add condition',
  'segment.condition.field': 'Field',
  'segment.condition.operator': 'Is',
  'segment.condition.value': 'Value',
  'segment.condition.remove': 'Remove',
  'segment.counting': 'counting…',
  /**
   * The member count, and the cap, as two sentences rather than a number with a
   * `+` stuck on it.
   *
   * English puts the marker on the figure (`500+ customers`); French puts it in
   * front of the figure (« au moins 500 clients »), where a suffix cannot go.
   * One key per state, so neither language has to build the other's word order.
   */
  'segment.count': '{count} customers',
  'segment.count.capped': '{count}+ customers',
  'segment.members.title': 'Who matches right now',
  'segment.members.note':
    'Worked out when you open this page. A segment stores the question, not the answer, so this changes as customers do.',
  'segment.members.none': 'Nobody matches these conditions today.',

  // Blog posts
  'articles.title': 'Blog posts',
  'articles.singular': 'post',
  'articles.plural': 'posts',
  'articles.add': 'Add blog post',
  'articles.filters.status': 'Visibility',
  'articles.status.published': 'Published',
  'articles.status.draft': 'Draft',

  // Messages
  'messages.title': 'Messages',
  'messages.singular': 'message',
  'messages.plural': 'messages',
  'messages.column.from': 'From',
  'messages.column.body': 'Message',
  'messages.column.status': 'Status',
  'messages.column.received': 'Received',
  'messages.filters.status': 'Status',
  'messages.status.new': 'Unread',
  'messages.status.read': 'Read',
  'messages.status.replied': 'Replied',
  'messages.status.spam': 'Spam',
  // Contact messages: the menu row, one message, and what can be done with it
  'nav.store.messages': 'Messages',
  'nav.unread': '{count} unread',
  'messages.detail.title': 'Message from {name}',
  'messages.detail.page': 'Sent from the page {page}',
  'messages.action.reply': 'Reply by email',
  'messages.action.read': 'Mark as read',
  'messages.action.unread': 'Mark as unread',
  'messages.action.delete': 'Delete',
  'messages.reply.subject': 'Re: your message',
  'messages.delete.title': 'Delete this message?',
  'messages.delete.body':
    'This cannot be undone. The message and the sender’s details are erased here. An email you have already received stays in your mailbox.',
  'messages.delete.cancel': 'Cancel',
  'messages.failed': 'That change could not be saved. Try again.',
  'messages.gone': 'This message has already been deleted.',
  // Addresses left in a theme's sign-up form
  'subscribers.title': 'Subscribers',
  'subscribers.singular': 'subscriber',
  'subscribers.plural': 'subscribers',
  'subscribers.badge': 'Subscriber',
  'subscribers.column.address': 'Address',
  'subscribers.column.since': 'Subscribed',
  'subscribers.column.page': 'Page',
  'subscribers.export': 'Export as CSV',
  'subscribers.export.failed': 'The file could not be made. Try again.',
  'subscribers.exported': 'Last exported {when}',
  'subscribers.exportedBy': 'Last exported {when} by {who}',
  'subscribers.action.delete': 'Remove subscriber',
  'subscribers.delete.title': 'Remove this subscriber?',
  'subscribers.delete.body':
    'This cannot be undone. The address is erased from your subscribers. Messages this person sent you are separate and stay until you delete them, and so does any file you have already exported.',

  // Discounts
  'discounts.title': 'Discounts',
  'discounts.subtitle': 'Codes a shopper types at checkout',
  'discounts.list.title': 'Your codes',
  'discounts.list.empty': 'No discount codes yet.',
  'discounts.create.title': 'Create a code',
  'discounts.create.action': 'Create code',
  'discounts.create.note':
    'A new code starts as a draft. Activate it when the dates and the amount are right — a draft is never accepted at checkout.',
  'discounts.failed': 'That did not work',
  'discounts.status.draft': 'Draft',
  'discounts.status.active': 'Active',
  'discounts.status.archived': 'Archived',
  'discounts.activate': 'Activate',
  'discounts.pause': 'Pause',
  'discounts.archive': 'Archive',
  'discounts.until': 'until {date}',
  'discounts.used': 'Used {count} times',
  'discounts.used.limited': 'Used {count} of {limit} times',
  'discounts.describes.percentage': '{value}% off',
  'discounts.describes.fixed': '{amount} {currency} off',
  'discounts.field.code': 'Code',
  'discounts.field.code.help': 'Letters, numbers and hyphens. Shoppers type this, so keep it short.',
  'discounts.field.kind': 'Takes off',
  'discounts.kind.percentage': 'A percentage',
  'discounts.kind.fixed': 'A fixed amount in {currency}',
  'discounts.field.percent': 'Percentage off',
  'discounts.field.amount': 'Amount off in {currency}',
  'discounts.field.minimum': 'Minimum basket in {currency}',
  'discounts.field.limit': 'Total uses allowed',
  'discounts.field.endsAt': 'Ends on',
  'discounts.field.optional': 'Optional.',
  'discounts.column.code': 'Code',
  'discounts.column.kind': 'Takes off',
  'discounts.column.status': 'Status',
  'discounts.column.used': 'Used',

  /**
   * Discount refusals, merchant side — **B66-005 / R32**.
   *
   * The shopper half of this module has spoken in keys since Batch 66; these
   * are the fifteen the MERCHANT can hit, and until Batch 70 every one of them
   * was an English sentence written at the throw site and forwarded to the
   * screen as `detail`. As with the request refusals above, the English here is
   * a TRANSLATION of the rule, not the rule — rewording it cannot break a
   * client, because clients branch on `reason`.
   *
   * Each says what happened and what to do next, because they all arrive on a
   * form the merchant is in the middle of filling in.
   */
  'discount.rule.codeRequired': 'Give the discount a code shoppers will type.',
  'discount.rule.codeTooLong': 'That code is longer than {max} characters.',
  'discount.rule.codeCharacters': 'Use letters, numbers and hyphens only — no spaces.',
  'discount.rule.codeTaken': '{code} is already in use. Pick a different code.',
  'discount.rule.kindRequired': 'Choose whether this takes a percentage or a fixed amount off.',
  'discount.rule.valueWhole': 'The amount has to be a whole number greater than zero.',
  'discount.rule.percentageTooHigh': 'A percentage cannot be more than {max}.',
  'discount.rule.currencyRequired': 'A fixed amount needs the currency it is in.',
  'discount.rule.currencyInvalid': 'A fixed amount needs a three-letter currency code, such as USD.',
  'discount.rule.endBeforeStart': 'The end date has to be after the start date.',
  'discount.rule.minimumNegative': 'A minimum basket cannot be negative.',
  'discount.rule.usageLimitWhole': 'A usage limit has to be a whole number, at least {min}.',
  'discount.rule.dateUnreadable': 'That is not a date this platform can read.',
  'discount.rule.statusUnknown': 'That is not a status a discount can have.',
  'discount.rule.notFound': 'That discount does not exist in this store.',
  'discount.rule.alreadyEnded':
    'That code ended on {ends} — change the end date before making it active.',

  /**
   * Why a redirect was refused — **B74-002** (§4.9.4 / R32 / §9.24).
   *
   * Batch 74 raised one of these to prove a Banner's tone word and found the
   * banner French around an English sentence: `Erreur :` announced, and then
   * *"/not-a-path" → "also-not-a-path": a redirect may only point at a path on
   * this store*. That sentence was the platform's LOG line, written at the
   * throw site, delivered to a merchant because nothing else was on the wire.
   *
   * These are what a merchant reads. The operator's version still exists,
   * beside the union in `domain/redirects.ts`, and nothing renders it to a
   * person. `{from}`, `{to}` and `{headers}` are the merchant's own words —
   * paths they typed, columns their file had — never a platform phrase
   * (**B58-005**).
   */
  'redirect.rule.targetOffSite':
    'The target has to be a path that starts with “/”, or a full address that starts with https:// or http://.',
  'redirect.rule.fromNotPath': 'The path being redirected has to start with “/”.',
  'redirect.rule.selfLoop': 'That path already leads there — a rule cannot point at itself.',
  // Pages, files, menus and redirects: the parity round.
  'redirect.table.kind': 'Type',
  'redirect.view.all': 'All',
  'redirect.filter.added': 'Date added',
  'redirect.none.heading': 'No redirects found',
  'redirect.none.body': 'Change the search or remove the filter to see more.',
  'redirect.added.week': 'Last 7 days',
  'redirect.added.month': 'Last 30 days',
  'redirect.added.quarter': 'Last 90 days',
  'redirect.added.year': 'Last 12 months',
  'redirect.bulk.delete': 'Delete selected redirects',
  'redirect.row.open': 'Edit {path}',
  'redirect.export.heading': 'Export URL redirects',
  'redirect.export.submit': 'Export URL redirects',
  'redirect.export.which': 'Export',
  'redirect.export.page': 'Current page',
  'redirect.export.all': 'All redirects',
  'redirect.export.selected': 'Selected: {count}',
  'redirect.export.as': 'Export as',
  'redirect.export.spreadsheet': 'CSV for a spreadsheet program',
  'redirect.export.plain': 'Plain CSV file',
  'redirect.import.upload': 'Upload file',
  'redirect.import.change': 'Choose another file',
  'redirect.import.drop': 'or drop a CSV file here',
  'redirect.import.sample': 'Download a sample file',
  'redirect.import.back': 'Back',
  'redirect.import.review': 'Review the import',
  'redirect.import.review.body': 'Nothing has changed yet. Importing {name} would give:',
  'redirect.import.finished': 'Import finished',
  'redirect.import.finished.body': '{name} was imported.',
  'redirect.import.count.created': 'New redirects',
  'redirect.import.count.updated': 'Updated redirects',
  'redirect.import.count.refused': 'Incorrect redirects',
  'redirect.import.refused.title': 'These lines cannot be imported',
  'menu.item.remove.named': 'Remove {title}',
  'files.sort.by.date': 'Date added',
  'files.sort.by.name': 'File name',
  'files.sort.by.size': 'File size',
  'files.download': 'Download',
  'files.folder.new': 'New folder',
  'files.folder.created': 'Folder created',
  'files.folder.renamed': 'Folder renamed',
  'files.folder.deleted': 'Folder deleted',
  'files.moved': 'Moved',
  'files.deleted.one': 'File deleted',
  'files.deleted.many': 'Files deleted',
  'files.folder.create': 'Create',
  'files.folder.name': 'Folder name',
  'files.folder.rename': 'Rename folder',
  'files.folder.renameShort': 'Rename',
  'files.folder.renameNamed': 'Rename the folder {name}',
  'files.folder.deleteNamed': 'Delete the folder {name}',
  'files.folder.moveTo': 'Move to',
  'files.folder.move': 'Move',
  'files.folder.moveCreate': 'Move and create',
  'files.folder.destination': 'Select a destination',
  'files.folder.all': 'Folders',
  'files.folder.path': 'Folders above',
  'files.folder.empty': 'This folder is empty',
  'files.folder.delete': 'Delete folder',
  'files.folder.delete.title': 'Delete the folder {name}?',
  'files.folder.delete.body': 'Everything in it is deleted too, also in the folders below it:',
  'files.folder.delete.empty': 'The folder is empty.',
  'files.folder.delete.more': 'And {count} more.',
  'files.folder.holds.files': 'Files',
  'files.folder.holds.folders': 'Folders',
  'files.picker.none': 'No files match. Clear the search or the filters to see every file.',
  'menu.pick.kinds': 'Link to',
  'menu.pick.back': 'Back to all links',
  'menu.pick.more': 'Only the first {count} are shown. Type a name to find another.',
  'menu.pick.clear': 'Remove link',
  'menu.pick.empty': 'There is nothing of this kind yet.',
  'menu.kind.collection': 'Collections',
  'menu.kind.product': 'Products',
  'menu.kind.page': 'Pages',
  'menu.kind.blog': 'Blogs',
  'menu.kind.article': 'Blog posts',
  'menu.kind.policy': 'Policies',
  'menu.kind.content_type': 'Lists of entries',
  'menu.kind.entry': 'Entries',
  'redirect.rule.homePage':
    'The home page cannot be redirected. Every visitor would be sent away from your store.',
  'redirect.rule.sourceTaken': '{from} already redirects to {to}. Remove that rule first.',
  'redirect.rule.notFound': 'That redirect is no longer here.',
  'redirect.rule.unknown': 'That rule could not be saved.',
  'redirect.import.emptyFile': 'There was no file content to import.',
  'redirect.import.noRows': 'That file has no rows.',
  'redirect.import.noPathColumn':
    'No column in that file names a path to redirect. It has: {headers}.',
  'redirect.import.tooManyRows':
    'That file has {count} rules and this import takes {max} at a time.',
  'redirect.failed': 'That did not work.',

  'redirect.rule.circle':
    'Together with a rule you already have, that would send visitors round in a circle.',
  'redirect.rule.tooLong': 'Keep each path to {max} characters.',
  'redirect.rule.reserved': 'The platform uses {from}, so it cannot be redirected.',
  'redirect.rule.changed':
    'Somebody else changed this redirect while you had it open. Reload the page to see their version.',
  'redirect.stale.pathMissing': 'No page answers at that address.',
  'redirect.export': 'Export',
  'redirect.import.open': 'Import',
  'redirect.import.file': 'Add file',
  'redirect.import.done': 'Close',
  'redirect.cancel': 'Cancel',
  'redirect.edit.heading': 'Edit redirect',
  'redirect.edit.submit': 'Save redirect',
  'redirect.search.placeholder': 'Search redirects',
  'redirect.delete.one': 'Delete this redirect?',
  'redirect.delete.many': 'Delete {count} redirects?',
  'redirect.delete.body':
    'Anyone following an old link will see your “not found” page instead. This cannot be undone.',

  // Online Store > Preferences.
  'nav.store.onlineStorePreferences': 'Preferences',
  'error.resource.preferences': 'online store preferences',
  'preferences.page.title': 'Preferences',
  'preferences.cancel': 'Cancel',
  'preferences.count': '{used} of {max} characters used',
  'preferences.home.help':
    'What a search engine can show for your home page. Leave the title blank to use your store name.',
  'preferences.home.title': 'Home page title',
  'preferences.home.description': 'Meta description',
  'preferences.image.heading': 'Social sharing image',
  'preferences.image.help':
    'Shown when somebody shares a link to your store and the page has no picture of its own. 1200 × 628 pixels works well.',
  'preferences.image.choose': 'Choose an image',
  'preferences.image.change': 'Change image',
  'preferences.image.remove': 'Remove',
  'preferences.image.none': 'There are no images in your files yet. Upload one first.',
  'preferences.error.titleTooLong': 'Keep the home page title to {max} characters.',
  'preferences.error.descriptionTooLong': 'Keep the meta description to {max} characters.',
  'preferences.error.changed':
    'Somebody else changed these preferences while you had them open. Reload the page to see their version.',
  'preferences.error.imageMissing': 'That image is no longer in your files.',
  'preferences.error.imageNotImage': 'Choose a JPEG, PNG, GIF or WebP image.',

  // Online Store > Preferences: who can see the store.
  'access.heading': 'Store access',
  'access.state.open': 'Public',
  'access.state.private': 'Private',
  'access.now.open':
    'Everyone can see the pages and posts you have published, and search engines can list them.',
  'access.now.password':
    'Only people with the password can see your store. Everyone else gets a password page at every address.',
  'access.now.noPassword':
    'Nobody can visit your store. Set a password to let people you choose look around.',
  'access.also.open': 'Drafts and hidden pages stay hidden.',
  'access.also.private':
    'Your feeds, sitemap and search are hidden too. Preview links you share work until they expire.',
  'access.files':
    'A private store is closed to visitors, but anyone who has a file’s own address can open that file. Do not upload anything that must stay secret.',
  'access.open': 'Open store',
  'access.close': 'Make private',
  'access.password.set': 'Password',
  'access.password.change': 'New password',
  'access.password.help':
    'At least 6 characters. You share it with visitors, so do not use the one you sign in with.',
  'access.password.changeHelp':
    'A password is set. After a change, everyone who used the old one has to enter the new one.',
  'access.password.remove': 'Remove password',
  'access.message.label': 'Message to your visitors',
  'access.message.help': 'Shown on the password page. Leave it blank to show no message.',
  'access.confirm.open.title': 'Open your store?',
  'access.confirm.open.body':
    'Everyone will be able to see the pages and posts you have published, starting now.',
  'access.confirm.open.action': 'Open store',
  'access.confirm.private.title': 'Make your store private?',
  'access.confirm.private.body':
    'Visitors will see a password page at every address, starting now. Pages may drop out of search results while the store is private.',
  'access.confirm.private.noPassword':
    'Visitors will see a password page at every address, starting now. No password is set, so nobody will be able to enter.',
  'access.confirm.private.action': 'Make private',
  'access.confirm.removePassword.title': 'Remove the password?',
  'access.confirm.removePassword.body':
    'While your store is private, nobody will be able to enter, including people who are visiting now.',
  'access.confirm.removePassword.action': 'Remove password',
  'access.done.open': 'Your store is open.',
  'access.done.private': 'Your store is private.',
  'access.done.removePassword': 'The password was removed.',
  'storeLanguage.title':
    'Your site is in {language}',
  'storeLanguage.body':
    'Its dates and the words of its theme are in this language. What you write stays as you write it.',
  'storeLanguage.change':
    'Change the language',
  'access.banner.title': 'Your store is private',
  'access.banner.password': 'Visitors need the password to see it.',
  'access.banner.noPassword': 'Nobody can visit it yet.',
  'access.banner.manage': 'Open your store',
  'access.error.state': 'Choose private or open.',
  'access.error.passwordShort': 'Use a password of at least {min} characters.',
  'access.error.passwordLong': 'Keep the password to {max} characters.',
  'access.error.messageLong': 'Keep the message to {max} characters.',
  'access.error.changed':
    'Somebody else changed store access while you had this open. Reload the page to see their version.',

  /**
   * Why a rule no longer leads anywhere (**B41-003**, keyed in Batch 75).
   *
   * A report rather than a refusal, and it sits on the same screen: leaving it
   * English would have made a French redirects page French in the banner and
   * English in the column underneath it.
   */
  'redirect.stale.productMissing': 'No published product with this handle.',
  'redirect.stale.collectionMissing': 'No published collection with this handle.',
  'redirect.stale.pageMissing': 'No published page with this handle.',
  'redirect.stale.blogMissing': 'No blog with this handle.',
  'redirect.stale.articleMissing': 'No published post with this handle in that blog.',
  'redirect.stale.entryMissing': 'No published entry with this handle in that content type.',
  'redirect.stale.otherSite': 'The target is on another site.',
  'redirect.stale.noProductHandle': 'The target has no product handle.',
  'redirect.stale.noCollectionHandle': 'The target has no collection handle.',
  'redirect.stale.noPageHandle': 'The target has no page handle.',
  'redirect.stale.noBlogHandle': 'The target has no blog handle.',
  'redirect.stale.noArticleHandle': 'The target has no article handle.',
  'redirect.stale.policyAlwaysPublished': 'Policy pages are always published.',
  'redirect.stale.pathNotChecked': 'This kind of path is not checked.',

  /**
   * The redirects screen's own words — **B75-001** (§4.9.1 / R20).
   *
   * Batch 75 made the refusal inside the banner speak French and left the page
   * around it in English: a merchant read *« Une redirection ne peut mener que
   * vers cette boutique… »* and then looked up at **URL redirects**, **Add a
   * redirect** and **Target missing**. One screen, migrated whole, because a
   * half-translated page is the state these packs exist to end.
   *
   * What stays English on purpose: the example paths (`/pages/summer-sale`,
   * `/collections/sale`, the CSV sample) are samples of the merchant's own
   * address space (**B67-003**), and `from` / `to` are the literal column
   * names their file must contain.
   */
  'redirect.page.title': 'URL redirects',
  'redirect.page.subtitle': 'Addresses that no longer exist, and where a visitor goes instead',
  'redirect.form.heading': 'Create URL redirect',
  'redirect.form.help':
    'Start both with a slash. To send visitors to another site, enter its full address, starting with https://.',
  'redirect.form.from': 'Redirect from',
  'redirect.form.to': 'Redirect to',
  'redirect.form.submit': 'Create URL redirect',
  'redirect.import.heading': 'Import URL redirects',
  'redirect.import.help':
    'Use a CSV file with the columns “Redirect from” and “Redirect to”. A redirect that already exists takes the new address from the file.',
  'redirect.import.submit': 'Import redirects',
  'redirect.import.row': 'Line {line} — {from}:',
  'redirect.import.blankPath': '(blank)',
  'redirect.empty.heading': 'No redirects yet',
  'redirect.empty.body':
    'Rename a page and one appears here automatically, so the old address keeps working. Add your own for links you printed, shared or advertised before the page existed.',
  'redirect.stale.bannerTitle': 'Some redirects lead nowhere',
  'redirect.stale.bannerOne':
    'One rule points at something that is no longer published. Anyone following that old link gets a redirect into a missing page.',
  'redirect.stale.bannerMany':
    '{count} rules point at something that is no longer published. Anyone following those old links gets a redirect into a missing page.',
  'redirect.automatic.one': '1 of these was created for you when something was renamed.',
  'redirect.automatic.many': '{count} of these were created for you when something was renamed.',
  'redirect.table.from': 'Redirect from',
  'redirect.table.to': 'Redirect to',
  'redirect.badge.targetMissing': 'Target missing',
  'redirect.badge.external': 'Leaves your store',
  'redirect.badge.automatic': 'Automatic',
  'redirect.badge.manual': 'Added by you',
  'redirect.row.delete': 'Delete',
  // Announced on arrival — "15 redirects" — and interpolated by the select-all
  // checkbox's own key (`kit.selectAll`, **B73-004**).
  'redirect.resource.singular': 'redirect',
  'redirect.resource.plural': 'redirects',

  /**
   * The failure page every screen shares — **B76-001** (§4.9.1 / R20).
   *
   * Fifty-five routes drew `ErrorState` with eighty-four English props between
   * them: `Could not load redirects`, `Could not load this transfer`, and forty
   * copies of `Is the API running? pnpm --filter @deservefirst/api start`. The
   * redirects page was French when it worked and English the moment its API
   * call failed, which is the one moment a merchant most needs to read it.
   *
   * ONE sentence, and a noun to put in it. `{resource}` is itself a catalogue
   * key — the only nested translation this repository allows, and only ever a
   * NOUN PHRASE carrying its own article, because French agreement belongs to
   * the noun and not to the sentence that borrows it.
   *
   * The **hint** was decided here rather than translated: a pnpm command is an
   * instruction to whoever runs the server, not to whoever runs the shop, and
   * it had no business on a merchant's screen in any language. What a merchant
   * can act on is "try again", so that is what the hint says now. The
   * diagnostic itself still reaches an operator — it is the `message` line,
   * which stays the runtime's own words on purpose.
   */
  'error.load': 'Could not load {resource}.',
  'error.notFound': 'Could not find {resource}.',
  'error.notFound.body':
    'Nothing at that address exists in this store. It may belong to another store in your organization.',
  'session.unreadable': 'This page could not be opened',
  'session.kept.title': 'The server is busy',
  'session.kept.body': 'It could not draw this page again. The page is as it was, with everything you typed. Try again in a moment.',
  'session.elsewhere.title': 'You have opened another store in another tab',
  'session.elsewhere.body':
    'This page belongs to {store}. It is as it was, with everything you typed. Nothing on it can be saved until you go back to {store}.',
  'session.elsewhere.back': 'Go back to {store}',
  'session.notOpened.title': '{store} could not be opened',
  'session.notOpened.body':
    'Another store is still open in this browser. If you are working in two stores at once, finish in the other tab first.',
  'session.notOpened.open': 'Open {store}',
  'error.resource.session': 'your account',
  'error.resource.partners': 'your partner accounts',
  'error.tooLong': 'That is longer than {max} characters. Shorten it and try again.',
  'error.textTooLong': 'This text is {over}% over the limit of {max} KB. Links, pictures and formatting count too. Shorten it or split it in two. Nothing you wrote has been lost.',
  'error.requestTooLarge': 'That is more than can be sent at once. Shorten it and try again.',
  'error.tooLongToStore': 'One of those texts is too long to save. Shorten it and try again.',
  'error.unreachable': 'The server did not answer. Try again in a moment.',
  'error.notKnown':
    'The server did not answer, so it is not known whether this was done. Reload the page to see before you do it again.',
  'stores.none.title': 'You have no store to open yet',
  'stores.none.body': 'Write posts, build pages and choose a design. A new store is private until you open it.',
  'stores.none.create': 'Create store',
  'stores.none.operator': 'Open the operator screens',
  'error.unknown': 'Something failed without saying what.',
  'error.hint.temporary': 'This is usually temporary. Try again in a moment.',
  'error.hint.noPublishedTheme': 'Does this store have a published theme?',
  'error.hint.newInstallLink': 'Ask the app to send you a new install link.',
  'error.searchFailed': 'Could not run that search.',
  'error.install.incomplete': 'This install link is incomplete.',
  'error.install.refused': 'This app cannot be installed.',
  'error.install.incomplete.body': 'It is missing the app, or the address to return to.',
  'error.install.notStarted': 'The install could not be started.',

  /**
   * The nouns, each with the article its own language needs.
   *
   * Lower-case and mid-sentence, because that is the only place they are used.
   * A screen's TITLE comes from the rail's key instead (`nav.store.*`), so the
   * two never have to agree about capitalisation.
   */
  'error.page.appLogs': 'Logs',
  'error.page.apiHealth': 'API health',
  'error.page.functions': 'Functions',
  'error.page.webhooks': 'Webhooks',
  'error.page.app': 'App',
  'error.page.versions': 'Versions',
  'error.page.organization': 'Organization',
  'error.page.search': 'Search',
  'error.page.blogs': 'Blogs',
  'error.page.messages': 'Contact messages',
  'error.page.installApp': 'Install app',
  'error.page.themeEditor': 'Theme editor',
  'error.resource.app': 'this app',
  'error.resource.apps': 'your apps',
  'error.resource.appLog': "this app's log",
  'error.resource.appApiHealth': "this app's API health",
  'error.resource.appFunctions': "this app's functions",
  'error.resource.appWebhooks': "this app's webhooks",
  'error.resource.appVersions': "this app's versions",
  'error.resource.adRequest': 'this request',
  'error.resource.adRequests': 'your requests',
  'error.resource.blog': 'this blog',
  'error.resource.blogs': 'blogs',
  'error.resource.catalog': 'this catalog',
  'error.resource.catalogs': 'catalogs',
  'error.resource.collection': 'this collection',
  'error.resource.collections': 'collections',
  'error.resource.companies': 'companies',
  'error.resource.company': 'this company',
  'error.resource.contentType': 'this content type',
  'error.resource.contentTypes': 'content types',
  'error.resource.customer': 'this customer',
  'error.resource.customers': 'customers',
  'error.resource.discounts': 'discounts',
  'error.resource.entry': 'this entry',
  'error.resource.giftCards': 'gift cards',
  'error.resource.inventory': 'inventory',
  'error.resource.locations': 'locations',
  'error.resource.mediaLibrary': 'the media library',
  'error.resource.menu': 'this menu',
  'error.resource.menus': 'menus',
  'error.resource.messages': 'messages',
  'error.resource.orders': 'orders',
  'error.resource.organisation': 'this organization',
  'error.resource.page': 'this page',
  'error.resource.pages': 'pages',
  'error.resource.partnerCatalogs': 'partner catalogs',
  'error.resource.post': 'this post',
  'error.resource.posts': 'blog posts',
  'error.resource.product': 'this product',
  'error.resource.products': 'products',
  'error.resource.purchaseOrder': 'this purchase order',
  'error.resource.purchaseOrders': 'purchase orders',
  'error.resource.redirects': 'redirects',
  'error.resource.request': 'this request',
  'error.resource.requests': 'requests',
  'error.resource.segment': 'this segment',
  'error.resource.segments': 'segments',
  'error.resource.stores': 'stores',
  'error.resource.transfer': 'this transfer',
  'error.resource.transfers': 'transfers',

  /**
   * Why an action was refused — **B77-001** (§4.9.4 / R32 / §9.24).
   *
   * Batch 77 keyed the failure page and left this English underneath it: a
   * French merchant read « Impossible de charger les cartes-cadeaux. » above
   * `No assigned role grants "giftCards.read".` The page was translated; the
   * refusal it displayed was not, and it arrived with `reason: null`, so no
   * screen could have translated it.
   *
   * `{permission}` and `{module}` are IDENTIFIERS — `giftCards.read`,
   * `gift-cards` — the same strings this platform uses in its own config, and
   * exactly what a merchant needs to quote to whoever administers their roles.
   * A param carrying `No assigned role grants` would move the English one level
   * in and hide it from every check (**B58-005**).
   *
   * Two keys for one `DenialReason`: a role that is short and a support session
   * issued with an explicit list are different facts, and the difference is the
   * only useful half of the message.
   */
  'access.refused.page': 'No access',
  'access.refused.title': 'You cannot open this page',
  'access.denied.permissionMissing':
    'Your role does not include “{permission}”. Ask whoever manages roles in this store to add it.',
  'access.denied.supportPermissionMissing':
    'This support session was issued without {permission}, so it cannot do this.',
  'access.denied.supportSessionExpired':
    'This support session has expired or been revoked. Start a new one to continue.',
  'access.denied.noStoreContext': 'Choose a store first — this action belongs to one.',
  'access.denied.storeMismatch':
    'That belongs to another store. Switch to it and try again.',
  'access.denied.moduleDisabledPlatform':
    '{module} is switched off for everyone right now. Nothing you can change from here.',
  'access.denied.moduleDisabledStore': '{module} is not enabled for this store.',
  'access.denied.notEntitled': 'This store’s plan does not include {module}.',
  'module.release.notSwitchable': '{module} can’t be switched. The platform can’t run without it.',
  'module.release.reasonRequired': 'Enter a reason for turning this module off.',
  'module.release.stateInvalid': 'Choose off, selected stores or public.',
  'module.release.unknownModule': 'No module called {module} is installed.',
  'module.release.requiredBy':
    '{module} is required by {dependents} in stores that would lose it. Turn those off, or release them to the same stores, first.',
  'module.release.requires':
    '{module} needs {dependencies}, which some of those stores don’t have. Release that to them first.',
  'module.release.storeRequiredBy': '{dependents} can’t work without {module}. Turn off {dependents} for this store first.',
  'module.release.storeRequires': '{module} needs {dependencies}, which this store has turned off. Turn that on first.',
  'module.release.unknownStores': 'These stores don’t exist: {stores}.',
  'module.release.storeListInvalid':
    'Choose each store once, to add or to remove, and no more than {limit} at a time.',
  'module.release.offEverywhere': '{module} is off for every store, so it can’t be turned on here.',
  'module.release.notReleasedHere': '{module} hasn’t been released to this store.',
  'module.release.versionInvalid': 'This change couldn’t be checked. Reload and try again.',
  'module.release.conflict':
    'Someone else changed {module}. Reload to see their change, then try again.',

  /**
   * The English a component holds in its STATE — **B74-001** (§4.9.1 / R20).
   *
   * Batch 74 keyed the design system's attributes and dated these: strings that
   * never appear in markup because they are assembled in an event handler and
   * put into `useState`. `setBusy(\`Uploading ${file.name}…\`)` is the shape —
   * invisible to a sweep for `aria-label=`, to a count of `title=`, and to
   * anyone reading JSX. The register said 13. Running the detector against the
   * tree before touching it found **81 across 51 files**.
   *
   * **Shared shapes share keys.** Forty-seven of those literals were one fact —
   * *the write did not go through* — spelled forty-seven ways: `Could not
   * save`, `Could not publish`, `Could not do that`, `The request failed`.
   * They are `state.actionFailed` and `state.saveFailed` now. The rule that
   * decided it: **if the sentence only says it failed, it is one key; if it
   * says what to do next, it keeps its own.** That is why the eight validation
   * messages stayed separate — "Enter the six-digit code." is an instruction,
   * not a status.
   *
   * `{name}`, `{count}` and `{min}` are the merchant's own file, their own
   * total, and a number this platform chose — never a phrase (**B58-005**).
   */
  'state.saved': 'Saved.',
  'state.saveFailed': 'Could not save.',
  'state.actionFailed': 'That did not work.',
  'state.staleWrite': 'Somebody else changed this first. Reload to see the current version.',
  'state.publishedOnlineStore': 'Published to Online Store.',
  'state.upload.busy': 'Uploading {name}…',
  'state.upload.failed': '{name} could not be uploaded.',
  'state.import.drafts.one': 'Imported 1 product as a draft.',
  'state.import.drafts.many': 'Imported {count} products as drafts.',
  'state.email.invalid': 'Enter a valid email address.',
  'state.password.required': 'Enter your password.',
  'state.password.mismatch': 'Those two passwords are not the same.',
  'state.code.sixDigits': 'Enter the six-digit code.',
  'state.code.recovery': 'Enter a recovery code.',
  'state.code.rejected': 'That code was not accepted.',
  'partner.error.createStore': 'Only an owner or administrator of this partner can create a store.',
  'partner.error.notActive': 'This partner account is not active, so it cannot create stores.',
  'partner.error.accessNotOffered':
    'Partner access to a client’s store is not available yet.',
  'partner.error.handoverNotOffered':
    'Handing a store to a client is not available yet.',
  'state.extension.loadFailed': 'This extension could not be loaded.',
  'state.extension.recalculated': 'The extension asked for a recalculation.',

  /**
   * The titles a screen writes in its own markup — **B73-003** (§4.9.1 / R20).
   *
   * Batch 73 counted them and refused to sweep them inside a kit pack; Batch 80
   * keyed the same screens' STATE and left these standing. The register said
   * 37 Banner / 23 Page / 9 placeholder. Attributing each hit to the element
   * that owns it found **92 across 57 files** — and three things the count did
   * not say:
   *
   *   1. **30 of them are not Banner or Page at all** — `AuthShell` (13),
   *      `EntityList` (8), `SettingsCard` (5) and one order-detail section
   *      header carry titles too;
   *   2. **all six placeholders are tenant samples** — `Linen apron`, `AP-01`,
   *      `GBP`, `My Store`, `/pages/summer-sale`, `/collections/sale` — which
   *      must STAY English (**B67-003**). That third of the gap was never work;
   *   3. **nineteen Banner titles already had keys.** `Could not save`,
   *      `Could not do that`, `Saved` are the summary above a body Batch 80
   *      keyed as `state.saveFailed` / `state.actionFailed` / `state.saved`.
   *      They reuse those keys rather than growing a parallel title vocabulary.
   *
   * What is below is only what had no key: a screen's own name, and the
   * banners that say something specific enough to be worth their own sentence.
   * Section names reuse the rail (`nav.*`) — the Batch 77 rule that an error
   * page is titled by the same key as the link that leads to it applies to the
   * working page too.
   */
  'auth.login': 'Log in',
  'auth.resetPassword': 'Reset your password',
  'auth.setNewPassword': 'Set a new password',
  'auth.passwordChanged': 'Password changed',
  'auth.checkInbox': 'Check your inbox',
  'auth.linkIncomplete': 'That link is incomplete',
  'auth.linkFailed': 'That link did not work',
  'auth.invitationFailed': 'That invitation did not work',
  'auth.emailConfirmed': 'Email confirmed',
  // Two keys rather than one sentence with a `{source}` in it: the thing being
  // named differs, and a param carrying `recovery code` / `authenticator app`
  // would be platform English inside a value (**B58-005**).
  'auth.twoStep.sub.recovery': 'Enter one of the recovery codes you saved.',
  'auth.twoStep.sub.app': 'Enter the six-digit code from your authenticator app.',
  'auth.partnerStart': 'How would you like to get started as a partner?',
  'auth.storeStart': 'What would you like to do first?',

  /**
   * The sign-in alternatives (**B82-036**, **B82-038**).
   *
   * Two keys for the coming-soon line rather than one, because the verb agrees
   * with the number of methods in both languages and the single English
   * sentence was already wrong for a list of one: `Google are coming soon.`
   */
  'signIn.or': 'or',
  'signIn.pending.one': '{methods} is coming soon. Use your email and password for now.',
  'signIn.pending.many': '{methods} are coming soon. Use your email and password for now.',
  'page.apiExplorer': 'API explorer',
  'page.modules': 'Modules',
  'page.developerMailbox': 'Developer mailbox',
  'page.chooseStore': 'Choose a store',
  'page.createCatalog': 'Create catalog',
  'page.partnerAccounts': 'Partner accounts',
  'page.scopeRequests': 'Scope requests',
  'page.security': 'Security',
  'page.installedApps': 'Installed apps',
  'page.activeCharges': 'Active charges',
  'page.pastCharges': 'Past',
  'page.chargesWaiting': 'Waiting for you',
  'page.customData': 'Metafields and metaobjects',
  'order.section.notesAndTags': 'Notes and tags',
  'order.items.unreadable': 'This order’s items could not be read just now. The order itself is unaffected.',
  'order.items.none': 'This order has no items recorded against it.',
  'order.address.none': 'This order has no address on it. One is captured at checkout.',
  'order.notes.notYet': 'Not available until orders can be edited, which is Phase 3.',
  /**
   * Titles a screen BUILT rather than wrote (**B81-003**).
   *
   * The rule this batch shipped reads quoted strings, so sixteen titles
   * assembled with backticks walked straight past it — a false green worth
   * more than the sixteen sentences. Every one that names a tenant thing takes
   * it as a {param}: the store's name, the app's name, the partner's. That is
   * the merchant's own word travelling through a platform sentence, not
   * platform English in a param (**B58-005**).
   *
   * The two counted ones are two keys each, because a French plural is not an
   * English plural with an `s` on it (**B74-003**).
   */
  'invitation.join': 'Join {name}',
  'invitation.sub.choosePassword': 'Choose a password. Then log in with it.',
  'invitation.sub.accept': 'Accept the invitation to get access.',
  // The same shape as `apiHealth.titled` above, and English for the same three
  // batches it was: the rule that polices markup titles read `title="…"` and
  // `` title={`…`} `` only when the template had two English words in it, so
  // `` `${appName} — functions` `` — one word, after a value — was invisible
  // (**B82-015**).
  'page.app.updateAccess': 'Update access',
  'page.app.install': 'Install app',
  'page.app.logs.sub': 'Every call {name} made in the last {days} days',
  'page.app.webhooks.sub': 'What {name} asked to hear about, and whether it heard',
  'page.handleVersion.sub': '/{handle} · version {version}',
  'page.currencyVersion.sub': '{currency} · version {version}',
  'extension.notShowing': '{name} is not showing',
  'metaobject.entriesUsing.one': '{count} entry uses this type',
  'metaobject.entriesUsing.many': '{count} entries use this type',

  /**
   * The content-type editor (**B82-038**).
   *
   * The definition's own name and a field's type are absent: they resolve
   * `metaobjects.column.name` and `metaobjects.column.type`, which the content
   * type list already holds for exactly those two things.
   *
   * `metaobject.field.name` is separate and is NOT the same key, even though
   * both read `Name`. It labels a field inside the type rather than the type —
   * the same reason `pages.views.all` and `customers.views.all` are two keys
   * for one English word, and the reason this catalogue can afford to be exact.
   */
  'metaobject.displayName': 'Display name',
  'metaobject.displayName.help': 'The field whose value names an entry in lists.',
  'metaobject.locked.note':
    'A field can change kind only when every value entries already hold fits the new one. A new field cannot start out required, because that would leave entries nobody can save: add it optional, fill it in, then require it.',
  'metaobject.fields': 'Fields',
  'metaobject.field.add': 'Add field',
  'metaobject.field.name': 'Name',
  'metaobject.field.key': 'Key',
  'metaobject.field.key.shape': 'Lowercase letters, digits and underscores',
  'metaobject.field.key.fixed': 'Fixed once saved',
  'metaobject.field.required': 'Required',
  'metaobject.reference.unknown': '“{field}” links to something this store does not have. Choose another one.',
  'metaobject.entry.add': 'Add entry',
  'metaobject.fieldType.single_line_text': 'Text (single line)',
  'metaobject.fieldType.multi_line_text': 'Text (multi line)',
  'metaobject.fieldType.rich_text': 'Rich text',
  'metaobject.fieldType.integer': 'Whole number',
  'metaobject.fieldType.decimal': 'Decimal',
  'metaobject.fieldType.boolean': 'True or false',
  'metaobject.fieldType.date': 'Date',
  'metaobject.fieldType.url': 'URL',
  'page.partnerSettings.sub': 'Settings for {name}',
  'variants.willBeRemoved.one': '{count} variant will be removed',
  'variants.willBeRemoved.many': '{count} variants will be removed',
  'auth.continueTo': 'Continue to {brand}',
  'partner.focus.question': 'What is your main focus as a {brand} partner?',
  'page.storeHome.welcome': 'Welcome to {name}',
  'company.theirReference': 'Their reference: {reference}',
  'page.newOfType': 'New {name}',
  'page.search.results.sub': 'Results for “{term}”',
  'page.partnerSearch.sub': 'Stores, apps and catalogs this organization can see',
  'order.section.payment': 'Payment',
  'order.section.customer': 'Customer',
  'order.section.shippingAddress': 'Shipping address',
  'banner.consent.personalData': 'This app is asking for personal data',
  'banner.consent.rightsMissing': 'You cannot approve this app',
  'banner.consent.rightsMissing.body': 'It asks for rights you do not have in this store. Ask somebody who has them to approve it. You are missing:',
  'apps.error.rightNotYours': 'You do not have “{permission}” in this store, so you cannot give it to an app.',
  'consent.intro.new': 'This app was written by someone else. It will be able to reach the following in your store until you remove it.',
  'consent.intro.installed': 'This app is already installed. It is asking to change what it can reach.',
  'consent.reach': 'What it can reach',
  'consent.reach.nothing': 'Nothing. This app is not asking for any access.',
  'consent.access.read': 'Read',
  'consent.access.write': 'Change',
  'consent.removable': 'You can remove this app at any time in Settings → Apps. Removing it stops its access immediately.',
  'consent.cancel': 'Cancel',
  'consent.blocked.body': 'Ask someone with permission to manage apps to complete this install.',
  'appScope.read_products.label': 'View products',
  'appScope.read_products.description': 'Read products, variants and collections.',
  'appScope.write_products.label': 'Manage products',
  'appScope.write_products.description': 'Create and change products, variants and collections.',
  'appScope.read_content.label': 'View content',
  'appScope.read_content.description': 'Read pages and entries of content types.',
  'appScope.write_content.label': 'Manage content',
  'appScope.write_content.description': 'Create and change pages and entries of content types.',
  'appScope.read_metaobjects.label': 'View entries',
  'appScope.read_metaobjects.description': 'Read entries, drafts included.',
  'appScope.write_metaobjects.label': 'Manage entries',
  'appScope.write_metaobjects.description': 'Create, change and delete entries. New ones stay drafts.',
  'appScope.publish_metaobjects.label': 'Publish entries',
  'appScope.publish_metaobjects.description': 'Show entries to visitors, or hide them. Needs managing entries as well.',
  'appScope.read_metaobject_definitions.label': 'View content types',
  'appScope.read_metaobject_definitions.description': 'See content types and their fields.',
  'appScope.write_metaobject_definitions.label': 'Manage content types',
  'appScope.write_metaobject_definitions.description': 'Create and change content types, and delete ones without entries.',
  'appScope.read_customers.label': 'View customers',
  'appScope.read_customers.description': 'Read customer records, without contact details.',
  'appScope.write_customers.label': 'Manage customers',
  'appScope.write_customers.description': 'Create and change customer records.',
  'appScope.read_customer_contact.label': 'View customer contact details',
  'appScope.read_customer_contact.description': 'Read customer email addresses and phone numbers.',
  'appScope.read_inventory.label': 'View inventory',
  'appScope.read_inventory.description': 'Read stock levels, locations and transfers.',
  'appScope.write_inventory.label': 'Manage inventory',
  'appScope.write_inventory.description': 'Adjust stock and manage transfers and purchase orders.',
  'appScope.read_orders.label': 'View orders',
  'appScope.read_orders.description': 'Read orders and requests.',
  'appScope.write_orders.label': 'Manage orders',
  'appScope.write_orders.description': 'Create and change orders and requests.',
  'banner.consent.blocked': 'You cannot install apps in this store',
  'banner.apps.stopped': 'We stopped this app',
  'banner.apps.merchantsInstall': 'What merchants install',
  'banner.apps.sandbox': 'What the sandbox allows',
  'banner.apps.notDeployed': 'This function was not deployed',
  // What happens when the merchant's own function fails. Two keys, because the
  // two outcomes are opposite and a reader has to be able to tell which one
  // they are looking at.
  'banner.apps.failureBlocks': 'If your function breaks, this action is blocked',
  'banner.apps.failureAllows': 'If your function breaks, the merchant carries on',
  'banner.apps.worthLooking': 'Worth looking at',
  'banner.explorer.realApi': 'This is the real API',
  'banner.mailbox.unavailable': 'Not available',
  'banner.company.onHold': 'On hold',
  'banner.receiving.complete': 'Complete',
  /**
   * The third and fourth spellings of a sentence this catalogue already owns
   * twice — `page.error.conflict` names a page, `themes.editor.conflict` names
   * a template. A per-noun key rather than one shared sentence, because French
   * agreement is decided by the noun (**B77-002**) and a formula would be
   * wrong the first time it met a feminine one.
   *
   * `banner.receiving.conflict` deliberately names nothing: that screen serves
   * purchase orders AND transfers, so its English says "this" and its French
   * says what changed rather than what it was.
   */
  'banner.receiving.conflict': 'Someone else changed this',
  'banner.metaobject.conflict': 'Someone else changed this entry',
  'banner.create.opening': 'Opening editor…',
  'banner.email.confirm': 'Confirm your email',
  'banner.email.sent': 'Confirmation sent',
  'banner.email.sent.body': 'Check {email}. The link works for 24 hours.',
  'banner.email.resend': 'Resend confirmation',
  'banner.email.sending': 'Sending…',
  'banner.email.failed': 'The email could not be sent. Try again in a moment.',

  /**
   * The line under the title, on the same screens — found by the same rule.
   *
   * Not in the register's count and not in the brief's three attributes, but a
   * `subtitle` is the Page's own words sitting directly under a title this
   * pack just translated: leaving them English would have shipped the exact
   * half-translated screen these packs exist to end. Seventeen of them.
   */
  'page.security.sub': 'How you sign in to your account.',
  'page.catalogs.sub':
    'Sets of products this organization offers to the merchants it works with',
  'page.partnerCatalogs.sub':
    'Sets of products the agencies you work with have published to this store',
  'page.developerMailbox.sub':
    'Messages the local transport captured instead of sending. Newest first.',
  'page.partnerLeads.sub': 'Merchants you have referred, and what came of them',
  'page.storePicker.sub': 'The stores you can open',
  'auth.emailConfirmed.sub': 'Thanks — we know we can reach you.',
  'auth.resetPassword.sub': 'We will email you a link to set a new one.',
  'auth.setNewPassword.sub': 'Choose something you have not used here before.',
  'auth.linkIncomplete.sub': 'Open the link from your email again, or ask for a new one.',
  'auth.passwordChanged.sub': 'Sign in with your new password.',
  'auth.organization.region.sub': 'This sets your payout region and the tax rules that apply.',
  'auth.organization.name.sub':
    'We use this to create your organization. You can change it later in settings.',
  'auth.organization.goal.sub': 'We use this to suggest resources and training.',
  'auth.storeStart.sub': 'Your answer only decides which screen opens first. You can do the rest at any time.',






  /**
   * The kit's own words, and the Entity Toolkit's — **B72-004 / R20**.
   *
   * The third layer of the same defect, and the one that proves the rule Batch
   * 72 wrote down: **six of these are attributes nobody can see.** `Dismiss` on
   * a banner's `×`, `Pagination` as a landmark, the name of a view picker, the two
   * page buttons whose visible text is `‹` and `›`, and the name of the thing a
   * tag's X removes. A merchant reading French heard every one of them in
   * English, and no screenshot of any screen would ever have shown it.
   *
   * The panels beside them are the same file's visible copy. Migrated together
   * rather than left for a fourth pack, because a French timeline whose Post
   * button says Post is the half-translated state these packs exist to end.
   */
  'kit.dismiss': 'Dismiss',
  'kit.moreActions': 'More actions',
  'kit.close': 'Close',
  'kit.views.new': 'Create new view',
  'kit.views.create': 'Create view',
  'kit.views.present': 'View: {name}',
  'kit.views.reset': 'Reset view',
  'kit.views.update': 'Update view',
  'kit.views.rename': 'Rename view',
  'kit.views.duplicate': 'Duplicate view',
  'kit.views.delete': 'Delete view',
  'kit.views.save': 'Save',
  'kit.views.saveAsNew': 'Save as new view',
  'kit.views.name': 'Name',
  'kit.views.name.help': 'Up to {max} characters.',
  'kit.views.copyOf': '{name} copy',
  'kit.views.delete.title': 'Delete view?',
  'kit.views.delete.body': '“{name}” is removed from your list. Nothing in it is deleted. This cannot be undone.',
  'kit.views.saved': 'View saved',
  'kit.views.deleted': 'View deleted',
  'kit.views.failed': 'The view could not be saved. Try again.',
  'kit.filters.open': 'Search and filter',
  'kit.filters.add': 'Add filter',
  'kit.filters.value': 'Choose: {name}',
  'kit.filters.none': 'No matching value',
  'kit.filters.clearSearch': 'Clear search',
  'kit.cancel': 'Cancel',
  'kit.sort': 'Sort',
  'kit.sort.asc': 'Ascending',
  'kit.sort.desc': 'Descending',
  'kit.sort.own': 'Default order',
  'kit.pagination': 'Pagination',
  'kit.pagination.previous': 'Previous page',
  'kit.pagination.next': 'Next page',
  'kit.views': 'Views',
  'kit.selectRow': 'Select {name}',
  'kit.tag.remove': 'Remove {name}',
  'kit.tag.item': 'item',
  'panel.tags': 'Tags',
  'panel.tags.add': 'Add',
  'panel.metafields.fromCategory': 'From category',
  'panel.seo': 'Search engine listing',
  'panel.seo.title': 'Page title',
  'panel.seo.description': 'Meta description',
  'panel.edit': 'Edit',
  'panel.translations': 'Translations',
  'panel.translations.outdated': 'Needs review',
  'panel.timeline': 'Timeline',
  'panel.timeline.comment': 'Leave a comment',
  'panel.timeline.commentPlaceholder': 'Leave a comment…',
  'panel.timeline.post': 'Post',

  /**
   * The kit holes the attribute denylist could not see — **B73-004 / R20**.
   *
   * Batch 73 keyed every attribute a grep for `aria-label="…"` can find and
   * closed by naming the shapes that grep cannot: a **default parameter**
   * (`accessibilityLabel = 'Loading'`), a **fallback** (`?? `Select item ${id}``,
   * `?? 'Back'`, `|| 'Untitled'`), a **ternary** (`revealed ? 'Hide' : 'Show'`)
   * and a **word held in a data table** (the banner tones). Every one of them is
   * copy that never appears beside the attribute it ends up in, which is why
   * three packs of sweeping the attributes themselves left them all standing.
   *
   * `{plural}`, `{id}`, `{title}` and `{module}` are VALUES: a resource name, a
   * row's id, the section a merchant clicked and the module that would provide
   * it. The key gives French its own word order; the value is interpolated
   * exactly as it arrived (**B67-003**).
   */
  'kit.loading': 'Loading',
  'kit.selectAll': 'Select all {plural}',
  'kit.selectRow.item': 'Select item {id}',
  'kit.row.position': 'row {position}',
  // The banner's tone as a WORD, for a reader who cannot see the colour.
  'kit.banner.info': 'Note',
  'kit.banner.success': 'Done',
  'kit.banner.warning': 'Warning',
  'kit.banner.critical': 'Error',
  'kit.colon': ':',
  'kit.about': '{name}: {value}',
  'kit.saveBar.short': 'Unsaved',
  'kit.saveBar.unsaved': 'Unsaved changes',
  'kit.save': 'Save',
  'kit.discard': 'Discard',
  'kit.discard.title': 'Discard your changes?',
  'kit.discard.body': 'Everything you changed since the last save will be lost.',
  'kit.discard.confirm': 'Discard changes',
  'kit.discard.keep': 'Keep editing',
  'kit.back': 'Back',
  // Named for what pressing it DOES, and it changes with the state.
  'kit.password.show': 'Show password',
  'kit.password.hide': 'Hide password',
  'kit.password.showShort': 'Show',
  'kit.password.hideShort': 'Hide',
  'kit.columns': 'Columns',
  'panel.seo.untitled': 'Untitled',
  'panel.seo.noDescription': 'No description yet.',
  'kit.unavailable.heading': '{title} is not part of this install',
  'kit.unavailable.body':
    'This section exists in the navigation because it belongs to the product’s structure, but no module in this install provides it yet. Nothing is broken and nothing is missing from your store.',
  'kit.unavailable.providedBy': 'It will appear here as soon as the {module} module is enabled.',

  /**
   * The frame's own words — **B71-005 / R20**.
   *
   * Batch 71 keyed every nav label and closed with the sentence that named
   * this: *the set of things that render is always larger than the set of
   * things that are declared.* These fifteen were never declarations — they are
   * literals inside `AdminFrame` and `PartnerFrame`, several of them
   * `aria-label` and `placeholder` attributes, which is why they survived a
   * pack that swept the rail and why nobody reading `navigation.ts` would ever
   * have found them.
   *
   * Both frames share this vocabulary rather than each keeping its own: they
   * already had two copies of the same three appearance words, and two copies
   * is how one of them stays English after the other is fixed.
   */
  'chrome.search': 'Search',
  'chrome.viewAs': 'View as',
  'chrome.assistant': 'Assistant',
  'chrome.alerts': 'Alerts',
  'chrome.alerts.unread': 'Alerts, {count} not seen',
  'chrome.alerts.unreadOnly': 'Show only what is not read',
  'chrome.alerts.readAll': 'Mark all as read',
  'chrome.alerts.none': 'Alerts about your store and account will show here',
  'chrome.alerts.noneUnread': 'Nothing unread',
  'chrome.alerts.new': 'Not read',
  'chrome.fold': 'Collapse navigation',
  'chrome.skip': 'Skip to content',
  'chrome.unfold': 'Expand navigation',
  'chrome.leaveSettings': 'Leave settings',
  'chrome.navPhone': 'Shortcuts',
  'chrome.more': 'More',
  'search.kinds': 'Search in',
  'search.recent': 'Recent searches',
  'search.recent.clear': 'Clear',
  'search.empty': 'Find anything in {store}',
  'search.screens': 'Go to',
  'search.all': 'See all results for “{term}”',
  'search.found': '{count} results',
  'search.found.one': '1 result',
  'alerts.messages.one': '1 unread message',
  'alerts.messages.many': '{count} unread messages',
  'alerts.messages.body': 'Sent through the contact form of your store.',
  'alerts.comments.one': '1 comment waits for your approval',
  'alerts.comments.many': '{count} comments wait for your approval',
  'alerts.comments.body': 'Visitors see a comment once it is approved.',
  'chrome.notifications': 'Notifications',
  'chrome.unread': '{count} unread',
  'chrome.navMain': 'Main',
  'chrome.navPartner': 'Partner',
  'chrome.notInInstall': 'Not in this install',
  'chrome.allStores': 'All stores',
  'chrome.organizations': 'Organizations',
  'chrome.appearance': 'Appearance',
  'chrome.appearance.system': 'System',
  'chrome.appearance.light': 'Light',
  'chrome.appearance.dark': 'Dark',
  'chrome.signOut': 'Sign out',
  'chrome.loading': 'Loading',
  'chrome.close': 'Close',
  'chrome.searchSettings': 'Search settings',
  'chrome.noSettingsMatch': 'No settings match “{filter}”.',
  'chrome.storeCount': '{count} {plural}',
  'chrome.store': 'store',
  'chrome.stores': 'stores',

  /**
   * The navigation's own words — **B70-004 / R20**.
   *
   * A rail is DATA: `navigation.ts` and every module manifest declare entries,
   * and neither has a translator or should have one. So the words were English
   * literals a shell printed verbatim, and a French merchant read a French page
   * inside an English rail — the half-translated state that reads worse than
   * either. The entry now carries a `labelKey` and the three frames resolve it.
   *
   * Keyed by the WORDS rather than by the slot: the orders module claims the
   * reference admin's `orders` row and relabels it "Requests", so keying by id
   * would have made one key mean two things depending on which module was
   * installed.
   */
  'nav.store.home': 'Home',
  'nav.store.orders': 'Orders',
  'nav.store.requests': 'Requests',
  'nav.store.drafts': 'Drafts',
  'nav.store.products': 'Products',
  'nav.store.collections': 'Collections',
  'nav.store.inventory': 'Inventory',
  'nav.store.purchaseOrders': 'Purchase orders',
  'nav.store.transfers': 'Transfers',
  'nav.store.partnerCatalogs': 'Partner catalogs',
  'nav.store.giftCards': 'Gift cards',
  'nav.store.customers': 'Customers',
  'nav.store.segments': 'Segments',
  'nav.store.companies': 'Companies',
  'nav.store.growth': 'Growth',
  'nav.store.discounts': 'Discounts',
  'nav.store.content': 'Content',
  'nav.store.pages': 'Pages',
  'nav.store.metaobjects': 'Content types',
  'nav.store.allContentTypes': 'All content types',
  'nav.store.files': 'Files',
  'nav.store.menus': 'Menus',
  'nav.store.blogPosts': 'Blog posts',
  'nav.store.markets': 'Markets',
  'nav.store.finance': 'Finance',
  'nav.store.analytics': 'Analytics',
  'nav.store.onlineStore': 'Online Store',
  'nav.store.agentic': 'Agentic',
  'nav.store.settings': 'Settings',
  'nav.store.urlRedirects': 'URL redirects',
  'nav.section.salesChannels': 'Sales channels',
  'nav.section.apps': 'Apps',
  'nav.partner.overview': 'Home',
  'nav.partner.apps': 'App distribution',
  'nav.partner.appAds': 'App ads',
  'nav.partner.sales': 'Sales',
  'nav.partner.themes': 'Themes',
  'nav.partner.payouts': 'Payouts',
  'nav.partner.team': 'Users',
  'nav.partner.settings': 'Organization',
  'nav.developer.stores': 'Stores',
  'nav.developer.apps': 'Apps',
  'nav.developer.catalogs': 'Catalogs',
  'nav.developer.partnerOrganization': 'Partner dashboard',
  'nav.settings.general': 'General',
  'nav.settings.plan': 'Plan',
  'nav.settings.billing': 'Billing',
  'nav.settings.payments': 'Payments',
  'nav.settings.checkout': 'Checkout',
  'nav.settings.customerAccounts': 'Customer accounts',
  'nav.settings.shipping': 'Shipping and delivery',
  'nav.settings.taxes': 'Taxes and duties',
  'nav.settings.locations': 'Locations',
  'nav.settings.markets': 'Markets',
  'nav.settings.apps': 'Apps',
  'nav.settings.salesChannels': 'Sales channels',
  'nav.settings.domains': 'Domains',
  'nav.settings.customerEvents': 'Customer events',
  'nav.settings.notifications': 'Notifications',
  'nav.settings.customData': 'Metafields and metaobjects',
  'nav.settings.languages': 'Languages',
  'nav.settings.privacy': 'Customer privacy',
  'nav.settings.policies': 'Policies',
  'nav.settings.organizationDetails': 'Organization',
  'nav.settings.organizationAccount': 'Users',

  // Pages — the list
  'pages.title': 'Pages',
  'pages.singular': 'page',
  'pages.plural': 'pages',
  'pages.add': 'Add page',
  // The Add menu's rows. `products.add`, `customers.add`, `pages.add` and
  // `articles.add` already existed and are REUSED rather than duplicated under a
  // create.* prefix — one sentence, one key, whichever screen says it.
  'collections.add': 'Add collection',
  'requests.add': 'Create request',
  'menus.add': 'Create menu',
  'transfers.add': 'Create transfer',
  'segments.add': 'Create segment',
  'companies.add': 'Add company',
  'purchaseOrders.add': 'Create purchase order',
  'metaobjects.add': 'Add content type',
  'pages.column.title': 'Title',
  'pages.column.status': 'Visibility',
  'pages.column.url': 'URL',
  'pages.column.published': 'Published',
  'pages.views.all': 'All',
  'pages.views.published': 'Published',
  'pages.views.draft': 'Drafts',
  'pages.filters.status': 'Visibility',
  'pages.status.published': 'Published',
  'pages.status.draft': 'Draft',

  // Pages — the editor
  'page.untitled': 'Untitled page',
  'page.save': 'Save',
  'page.duplicate': 'Duplicate',
  'page.reload': 'Reload',
  'page.field.title': 'Title',
  'page.field.content': 'Content',
  'page.field.content.help': 'A published page cannot be empty. Formatting is stored as HTML.',
  'page.field.handle': 'URL handle',
  'page.field.handle.help':
    'Old links keep working: renaming adds a redirect, listed under Online Store → URL redirects.',
  'page.images.insert': 'Insert image',
  'page.images.close': 'Close image picker',
  'page.images.empty': 'Upload an image in Content → Files to insert one here.',
  'page.error.save': 'Could not save',
  'page.error.duplicate': 'Could not duplicate this page',
  'page.error.conflict': 'Someone else changed this page',
  'page.sanitised.title': 'Some markup was removed',
  'page.sanitised.body':
    'Saved, without {removed}. A page body is rendered on your storefront as-is, so scripts, embeds and event handlers cannot be stored.',

  'page.visibility.title': 'Visibility',
  'page.visibility.visible': 'Visible',
  'page.visibility.hidden': 'Hidden',
  'page.visibility.publish': 'Publish',
  'page.visibility.unpublish': 'Unpublish',
  'page.visibility.firstPublished': 'First published {date}',
  'page.schedule.label': 'Schedule publication',
  'page.schedule.action': 'Schedule',
  'page.schedule.cancel': 'Cancel schedule',
  'page.schedule.set': 'Goes live {date}. Times are your browser’s.',
  'page.schedule.empty': 'Leave empty to publish by hand. Times are your browser’s.',
  'page.template.note':
    'Every page uses the theme’s default template. Choosing a different one is not part of this install.',

  'page.versions.title': 'Versions',
  'page.versions.empty':
    'No saved versions yet. Every save from now on keeps a copy of the title and body that you can come back to.',
  'page.versions.version': 'Version {number}',
  'page.versions.current': 'Current',
  'page.versions.restoredFrom': 'Restored from {version}',
  'page.versions.preview': 'Preview',
  'page.versions.hide': 'Hide',
  'page.versions.restore': 'Restore',
  'page.versions.empty.body': '(empty)',
  'policy.versions.note':
    'Restoring brings back the text only: the web address stays, and visitors see the restored text at once. The version you leave is kept, so you can go back again.',
  'page.versions.note':
    'Restoring brings back the title, the body and your custom fields only — the page keeps its web address and stays {visibility}. The version you leave is kept, so you can go back again.',

  // Rich text — the kit's own toolbar, on the same screen as Pages
  'richtext.more': 'More text tools',
  'richtext.toolbar': 'Text tools',
  'richtext.placeholder': 'Write something…',
  'richtext.style': 'Formatting',
  'richtext.style.p': 'Paragraph',
  'richtext.style.h1': 'Heading 1',
  'richtext.style.h2': 'Heading 2',
  'richtext.style.h3': 'Heading 3',
  'richtext.style.h4': 'Heading 4',
  'richtext.style.h5': 'Heading 5',
  'richtext.style.h6': 'Heading 6',
  'richtext.style.pre': 'Code block',
  'richtext.style.quote': 'Blockquote',
  'richtext.group.format': 'Text formatting',
  'richtext.group.align': 'Alignment',
  'richtext.group.lists': 'Lists and indentation',
  'richtext.group.insert': 'Insert',
  'richtext.group.edit': 'Clear and undo',
  'richtext.group.table': 'Table',
  'richtext.group.image': 'Image',
  'richtext.bold': 'Bold',
  'richtext.italic': 'Italic',
  'richtext.underline': 'Underline',
  'richtext.color': 'Color',
  'richtext.background-color': 'Background color',
  'richtext.color.use': 'Use color {value}',
  'richtext.color.custom': 'Custom color',
  'richtext.color.none': 'Default',
  'richtext.align.left': 'Align left',
  'richtext.align.center': 'Align center',
  'richtext.align.right': 'Align right',
  'richtext.align.justify': 'Justify',
  'richtext.ul': 'Bulleted list',
  'richtext.ol': 'Numbered list',
  'richtext.indent': 'Indent',
  'richtext.outdent': 'Outdent',
  'richtext.link': 'Insert link',
  'richtext.image': 'Insert image',
  'richtext.video': 'Video',
  'richtext.table': 'Insert table',
  'richtext.clear': 'Clear formatting',
  'richtext.undo': 'Undo',
  'richtext.redo': 'Redo',
  'richtext.source': 'HTML',
  'richtext.insert': 'Insert',
  'richtext.apply': 'Apply',
  'richtext.cancel': 'Cancel',
  'richtext.link.edit': 'Edit link',
  'richtext.link.remove': 'Remove link',
  'richtext.link.address': 'Link to',
  'richtext.link.text': 'Text to show',
  'richtext.link.title': 'Link title',
  'richtext.link.title.help': 'Shown when somebody points at the link.',
  'richtext.link.open': 'Open this link in',
  'richtext.link.open.same': 'The same window',
  'richtext.link.open.new': 'A new window',
  'richtext.link.help': 'A web address, an email address, or a path on this store such as /pages/about.',
  'richtext.link.invalid': 'Enter a web address, an email address or a path on this store.',
  'richtext.video.add': 'Insert video',
  'richtext.video.named': 'Video: {title}',
  'richtext.video.address': 'Video address',
  'richtext.video.help': 'Paste a YouTube or Vimeo link, or its embed code.',
  'richtext.video.invalid': 'That is not a YouTube or Vimeo video.',
  'richtext.video.title': 'Title',
  'richtext.video.title.help': 'Read aloud to people who cannot see the video.',
  'richtext.video.file.choose': 'Choose from Files',
  'richtext.video.file.remove': 'Use another video',
  'richtext.video.file.unplayable': 'This browser cannot play the video, so some readers will not see it. An MP4 file plays almost everywhere.',
  'richtext.video.cover.add': 'Add cover picture',
  'richtext.video.cover.change': 'Change cover picture',
  'richtext.video.cover.remove': 'Remove cover picture',
  'richtext.image.hint': 'Alt text, size and alignment. You can also double-click the image.',
  'richtext.image.edit': 'Image details',
  'richtext.image.remove': 'Remove image',
  'richtext.image.alt': 'Alt text',
  'richtext.image.alt.help': 'Describe the image for people who cannot see it.',
  'richtext.image.width': 'Width in pixels',
  'richtext.image.width.help': 'Leave empty for the image’s own size.',
  'richtext.image.width.invalid': 'Enter a whole number up to 9999.',
  'richtext.image.spacing': 'Spacing in pixels',
  'richtext.image.spacing.help': 'Empty space kept on each side of the image.',
  'richtext.image.spacing.invalid': 'Enter a whole number up to {max}.',
  'richtext.image.align': 'Alignment',
  'richtext.image.align.none': 'With the text',
  'richtext.image.align.left': 'Left',
  'richtext.image.align.center': 'Center',
  'richtext.image.align.right': 'Right',
  'richtext.image.wrap': 'Wrap text around image',
  'richtext.image.wrap.help': 'Choose left or right alignment first.',
  'richtext.table.rows': 'Rows',
  'richtext.table.columns': 'Columns',
  'richtext.table.header': 'First row is a header',
  'richtext.table.range': 'Enter a number from 1 to {max}.',
  'richtext.table.rowBefore': 'Insert row above',
  'richtext.table.rowAfter': 'Insert row below',
  'richtext.table.columnBefore': 'Insert column before',
  'richtext.table.columnAfter': 'Insert column after',
  'richtext.table.rowDelete': 'Delete row',
  'richtext.table.columnDelete': 'Delete column',
  'richtext.table.tableDelete': 'Delete table',
  'richtext.table.merged': 'This table has merged cells. Edit its rows and columns in the HTML.',
  'richtext.source.label': '{label}, HTML',
  'richtext.source.willRemove': 'Saving will remove: {removed}',
  'richtext.source.removed': 'Removed because it cannot be stored: {removed}',
  'richtext.paste.images': 'Images not pasted: {count}. Add them from Files instead.',
  'richtext.paste.files': 'Add images from Files with the image button.',

  'page.seo.title': 'Search engine listing',
  'page.seo.description':
    'How this page appears in search results. Leave a field blank and the page’s own title and content are used.',
  'page.seo.pageTitle': 'Page title',
  'page.seo.metaDescription': 'Meta description',
  'page.seo.canonical': 'Canonical URL',
  'page.seo.canonical.help':
    'Optional. Point search engines at the original when this page duplicates one.',
  'page.seo.noIndex': 'Hide from search engines',
  'page.seo.noIndex.help': 'Adds noindex. The page stays reachable by anyone with the address.',
  'page.seo.noFollow': 'Do not follow links on this page',
  'page.seo.hidden': 'Hidden from search',
  'collection.seo.fieldTitle': 'Collection title',
  'collection.field.title': 'Title',
  'collection.field.description': 'Description',
  'collection.field.handle': 'Handle',
  'collection.untitled': 'Untitled collection',

  /**
   * The condition builder, whose whole vocabulary was declared in English
   * (**B82-038**).
   *
   * `Vendor` and `Price` are deliberately absent: those rows resolve
   * `products.filters.vendor` and `products.column.price`, which hold the same
   * words for the same reason on the product list. Two keys for one word is how
   * two words start to drift.
   */
  'collection.section.conditions': 'Products must match',
  'collection.section.exclusions': 'But exclude products matching',
  'collection.match.all': 'all conditions',
  'collection.match.any': 'any condition',
  'collection.condition.field': 'Field',
  'collection.condition.operator': 'Condition',
  'collection.condition.value': 'Value',
  'collection.condition.add': 'Add condition',
  'collection.condition.remove': 'Remove',
  'collection.condition.minorUnits': 'In minor units — 1000 means 10.00',
  'collection.condition.none':
    'With no conditions this stays a manual collection — you choose its products directly.',
  'collection.condition.field.title': 'Product title',
  'collection.condition.field.type': 'Product type',
  'collection.condition.field.tag': 'Tag',
  'collection.condition.field.compareAtPrice': 'Compare-at price',
  'collection.condition.field.inventoryQuantity': 'Inventory quantity',
  'collection.exclusion.add': 'Add exclusion',
  'collection.exclusion.precedence':
    'An exclusion always wins. A product matching an exclusion is out, however many conditions above it matched.',
  /**
   * The operators, which are the reason the French here is not a translation of
   * the English word for word (**B77-002**).
   *
   * `is equal to` would be « est égal à », and the field beside it is `Product
   * title` on one row and `Inventory quantity` on the next — « égal » agrees
   * with the first and « égale » with the second, and the select has no way to
   * know which. Every French operator below is invariable instead, so one
   * string is right for all seven fields.
   */
  'collection.operator.equals': 'is equal to',
  'collection.operator.notEquals': 'is not equal to',
  'collection.operator.contains': 'contains',
  'collection.operator.notContains': 'does not contain',
  'collection.operator.startsWith': 'starts with',
  'collection.operator.endsWith': 'ends with',
  'collection.operator.greaterThan': 'is greater than',
  'collection.operator.lessThan': 'is less than',
  'collection.type.automated.note':
    'Members come from the conditions. Adding a product directly is refused — membership would have two sources of truth.',
  'collection.type.manual.note':
    'You choose the members. Adding a condition makes this collection automated.',
  'article.seo.fieldTitle': 'Post title',
  'page.field.body': 'Content',
  'article.field.title': 'Title',
  'article.field.body': 'Body',
  'article.field.excerpt': 'Excerpt',
  'article.field.handle': 'Handle',
  'page.seo.save': 'Save search listing',
  'page.seo.error': 'That did not save',

  'page.history.title': 'History',
  'page.history.created': '“{title}” created',
  'page.history.edited': '“{title}” edited',
  'page.history.deleted': '“{title}” deleted',
  'page.history.published': '“{title}” made visible',
  'page.history.unpublished': '“{title}” hidden',
  'page.history.copied': '“{title}” duplicated from “{from}”',
  'page.history.restored': '“{title}” restored to version {version}',
  'page.history.empty': 'Nothing recorded yet. Edits made from now on are listed here.',
  'page.history.note':
    'A record of what changed, and when. The wording itself lives in Versions above — edits made before versions were kept have a row here and nothing to restore to.',

  // Organization — the whole screen
  'organization.title': 'Organization',
  'organization.subtitle': 'The business these stores trade under',
  'organization.error.title': 'That did not save',
  'organization.name': 'Organization name',
  'organization.name.help': 'What staff see above every store in this organization.',
  'organization.readOnly': 'Your seat can see this but not change it.',
  'organization.save': 'Save',
  'organization.counts.stores.one': '1 store',
  'organization.counts.stores.many': '{count} stores',
  'organization.counts.people.one': '1 person',
  'organization.counts.people.many': '{count} people',
  'organization.rename.failed': 'Could not rename this organization.',
  'organization.entities.description':
    'The legal companies behind this organization. This is a record for now: a store cannot be linked to one yet.',
  'organization.entities.failed': 'Could not add that company.',
  'organization.failed': 'That did not work.',

  'organization.entities.title': 'Business entities',
  'organization.entities.empty':
    'No company recorded yet.',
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
  'organization.entities.invoiceHelp':
    'The name it is registered under.',
  'organization.entities.archived': 'Archived',
  'organization.entities.archive': 'Archive',
  'organization.entities.restore': 'Restore',

  'organization.stores.title': 'Stores',
  'organization.users.title': 'Users',
  'organization.users.hidden': 'Your seat cannot see who else has access.',
  'organization.users.noRole': 'No role',

  'organization.invitations.title': 'Invitations',
  'organization.invitations.description':
    'An invitation emails a link. Nobody gains access until they follow it — until then they are listed here and can be withdrawn.',
  'organization.invitations.empty': 'No invitations are outstanding.',
  'organization.invitations.email': 'Email address',
  'organization.invitations.role': 'Can act as',
  'organization.invitations.send': 'Send invitation',
  'organization.invitations.sent.body':
    'An email is on its way to {email}. They become a colleague once they accept. If the address refuses it, the list below says so and you can correct it.',
  'organization.invitations.cannot': 'Your seat cannot invite people.',
  'organization.invitations.invited': 'Pending',
  'organization.invitations.withdrawn': 'Withdrawn',
  'organization.invitations.undelivered': 'Not delivered',
  'organization.invitations.undelivered.body':
    'The email came back from {email}, so nobody was invited. Check the address and send it again.',
  'organization.invitations.correct': 'Correct and send again',
  'organization.invitations.withdraw': 'Withdraw',
  'organization.invitations.invitedBy': 'invited by {name}',


  // Organization — roles
  'roles.add': 'Add role',
  'roles.list.help': 'A role is what somebody can do. Open one to see everything in it.',
  'roles.people.one': '{count} person',
  'roles.people.many': '{count} people',
  'roles.copyName': 'Copy of {name}',
  'roles.builtIn.help': 'A built-in role cannot be changed. Duplicate it to make one of your own.',
  'roles.duplicate': 'Duplicate',
  'roles.deleted': 'Role deleted',
  'languages.actions': 'Actions for {name}',
  'roles.details': 'Role details',
  'roles.description': 'Description',
  'roles.description.help': 'What the role is for, for the people who give it.',
  'roles.permissions': 'Permissions',
  'roles.permissions.search': 'Search permissions',
  'roles.permissions.none': 'No permission has that in its name.',
  'roles.notYours': 'You do not have this yourself in every store.',
  'roles.delete': 'Delete role',
  'roles.delete.title': 'Delete “{name}”?',
  'roles.delete.body': 'This action can’t be undone.',
  'roles.group.all': 'Everything in {group}',
  'roles.group.count': '{on} of {all} chosen',
  'staff.addUsers': 'Add users',
  'roles.group.store': 'Home and activity',
  'roles.group.orders': 'Orders',
  'roles.group.products': 'Products',
  'roles.group.inventory': 'Inventory',
  'roles.group.giftCards': 'Gift cards',
  'roles.group.customers': 'Customers',
  'roles.group.analytics': 'Analytics',
  'roles.group.growth': 'Growth',
  'roles.group.discounts': 'Discounts',
  'roles.group.content': 'Content',
  'roles.group.files': 'Files',
  'roles.group.onlineStore': 'Online store',
  'roles.group.apps': 'Apps and themes',
  'roles.group.settings': 'Store settings',
  'roles.group.finance': 'Finance',
  'roles.group.organization': 'Organization',
  'roles.group.other': 'Other',
  'languages.add': 'Add language',
  'languages.add.do': 'Add',
  'languages.choose': 'Language',
  'languages.add.help': 'It is published as soon as you add it.',
  'languages.added': '{name} is now published.',
  'languages.default': 'Default',
  'languages.published': 'Published',
  'languages.makeDefault': 'Make default',
  'languages.makeDefault.title': 'Make {name} the default language?',
  'languages.makeDefault.body': 'Your site opens in this language, with its dates and the words of its theme. What you write stays as you write it.',
  'languages.madeDefault': '{name} is now the default language.',
  'languages.remove': 'Remove',
  'languages.remove.title': 'Remove {name}?',
  'languages.remove.body': 'Your site is no longer shown in this language. The translations are kept, in case you add it again.',
  'languages.removed': '{name} is no longer published.',
  'account.security': 'Password, two-step authentication and devices',
  'account.security.help': 'How you sign in, and where you are signed in.',
  'security.password.help': 'Use one that you use nowhere else.',
  'security.password.current': 'Current password',
  'security.password.new': 'New password',
  'security.password.change': 'Change password',
  'security.password.changed': 'Your password is changed.',
  'security.password.changed.others': 'Your password is changed, and your other devices are signed out.',
  'security.password.set': 'Set a password',
  'security.devices': 'Devices',
  'security.devices.help': 'Where you are logged in. Log out of any you do not recognize, then change your password.',
  'security.devices.others': 'Log out of other devices',
  'security.devices.others.title': 'Log out of all other devices?',
  'security.devices.others.body': 'You stay logged in here. Everywhere else, you will have to log in again.',
  'security.devices.others.done': 'Your other devices are logged out.',
  'security.device.on': '{browser} on {system}',
  'security.device.unknown': 'Unknown device',
  'security.device.this': 'This device',
  'security.device.now': 'Active now',
  'security.device.seen': 'Last used {date}',
  'security.device.ended': '{name} is logged out.',
  'domains.field.domain.help': 'For example, example.com. It must be a domain you own.',
  'domains.list': 'Your domains',
  'domains.records': 'DNS records',
  'charges.price.usage': 'Up to {price} per period, charged on use',
  'charges.price.once': '{price}, once',
  'charges.price.yearly': '{price} a year',
  'charges.price.monthly': '{price} every 30 days',
  'charges.price.trial': '{price}, after a free trial ({days} days)',
  'charges.test': 'Test: nothing is billed',
  'charges.used': '{used} used this period, {left} left',
  'charges.due': 'Due now: {price}',
  'charges.waiting.help': 'These apps have asked to charge your store. Nothing is billed until you approve.',
  'charges.approve': 'Approve',
  'charges.decline': 'Decline',
  'charges.none': 'No app is charging this store.',
  'charges.cancel': 'Cancel charge',
  'apps.installed.help': 'Software other people wrote, running against your store with the access you approved. Removing an app stops it at once.',
  'apps.installed.none': 'No apps are installed.',
  'apps.installed.stopped': 'Stopped by {brand}',
  'apps.installed.sensitive': 'Sensitive access',
  'apps.installed.suspended': 'It has been suspended across every store while we look into it.',
  'apps.installed.noAccess': 'This app has no access to anything.',
  'apps.installed.remove': 'Remove',
  'zones.everywhereElse': 'Everywhere else',
  'zones.more': '{countries} and {count} more',
  'organization.roles.title': 'Roles',
  'organization.roles.description':
    'What a colleague can do. Built-in roles cannot be changed; write your own for anything narrower.',
  'organization.roles.builtIn': 'Built in',
  'organization.roles.summary':
    'Permissions: {permissions} · People: {people}',
  'organization.roles.name': 'Role name',
  'organization.roles.choose': 'Choose what this role can do.',
  'organization.roles.notYours': 'you do not have this yourself in every store',
  'organization.roles.create': 'Create role',
  'organization.roles.delete': 'Delete',
  'organization.roles.delete.title': 'Delete the role “{name}”?',
  'organization.roles.delete.body': 'Nobody can be given it afterwards. This cannot be undone.',
  'organization.roles.edit': 'Edit',
  'organization.roles.cancelEdit': 'Cancel',
  'organization.roles.save': 'Save role',
  'organization.roles.editing': 'Editing an existing role. Saving replaces what it can do.',
  'organization.roles.failed': 'Could not save that role.',

  // App ads â the partner surface. A request for a placement, not a purchase:
  // nothing here is sold, delivered or billed, and the copy has to keep saying
  // so or the form starts implying a marketplace that does not exist.
  'ads.title': 'App ads',
  'ads.subtitle': 'Ask the platform to promote one of your apps',
  'ads.failed': 'That did not work',
  'ads.how.body':
    'Placements are not sold or charged for yet, and nothing is being delivered — there are no impressions or spend to show you, and this page will not invent any. A request tells the platform what you want; somebody answers it here.',
  'ads.list.title': 'Your requests',
  'ads.list.empty': 'You have not asked for a placement yet.',
  'ads.status.draft': 'Draft',
  'ads.status.submitted': 'Sent',
  'ads.status.accepted': 'Accepted',
  'ads.status.declined': 'Declined',
  'ads.status.withdrawn': 'Withdrawn',
  'ads.placement.app-directory': 'App directory',
  'ads.placement.app-detail-related': 'Related apps, on an app’s page',
  'ads.placement.partner-newsletter': 'Partner newsletter',
  'ads.from': 'from {date}',
  'ads.to': 'to {date}',
  'ads.awaiting.you': 'Waiting on you.',
  'ads.awaiting.platform': 'Waiting on the platform.',
  'ads.said': 'The platform said: {reason}',
  'ads.send': 'Send to the platform',
  'ads.withdraw': 'Withdraw',
  'ads.create.title': 'Ask for a placement',
  'ads.create.action': 'Save as draft',
  'ads.create.noApps': 'You have no apps to promote yet. Publish one first.',
  'ads.field.name': 'What is this for?',
  'ads.field.name.help': 'A name you will recognise in this list.',
  'ads.field.app': 'App',
  'ads.field.placement': 'Placement',
  'ads.field.from': 'From',
  'ads.field.to': 'To',
  'ads.field.note': 'Anything the platform should know',

  // App ads — one request, and the sentence the badge cannot carry.
  'ads.detail.subtitle': 'A placement request',
  'ads.detail.back': 'All requests',
  'ads.detail.state': 'Where this stands',
  'ads.detail.state.draft': 'Saved, and nobody has been asked yet.',
  'ads.detail.state.submitted': 'With the platform. Nothing happens to your app while it is being read.',
  'ads.detail.state.accepted': 'The platform agreed to this request.',
  'ads.detail.state.declined': 'The platform turned this request down.',
  'ads.detail.state.withdrawn': 'You took this back before it was answered.',
  'ads.detail.awaiting.you': 'It is your turn — send it when you are ready.',
  'ads.detail.awaiting.platform': 'It is the platform’s turn.',
  'ads.detail.decidedOn': 'Answered on {date}.',
  'ads.detail.reason': 'The platform said: {reason}',
  'ads.detail.accepted.title': 'Accepted is not running',
  'ads.detail.accepted.body':
    'Somebody at the platform agreed to this request. That is all that has happened: no placement is being delivered, nothing is being shown to any merchant, and you are not being charged. There are no impressions, clicks or spend behind this screen because there is nothing running to measure.',
  'ads.detail.accepted.next':
    'When placements do start being delivered, this is where the numbers will appear — real ones, from real delivery.',
  'ads.detail.request': 'What you asked for',
  'ads.detail.app': 'App',
  'ads.detail.placement': 'Placement',
  'ads.detail.window': 'Dates',
  'ads.detail.window.value': '{from} to {to}',
  'ads.detail.window.open': 'open',
  'ads.detail.window.any': 'No dates — whenever suits the platform',
  'ads.detail.note': 'Your note',

  // Inventory â the one list that is not EntityList, so it carries its own copy.
  'inventory.title': 'Inventory',
  'inventory.noLocations': 'No locations yet — add one in Settings before counting stock.',
  'inventory.location': 'Location',
  'inventory.location.all': 'All locations',
  'inventory.count.one': '{count} item',
  'inventory.count.many': '{count} items',
  'inventory.column.product': 'Product',
  'inventory.column.sku': 'SKU',
  'inventory.column.incoming': 'Incoming',
  'inventory.column.committed': 'Committed',
  'inventory.column.available': 'Available',
  'inventory.column.onHand': 'On hand',
  'inventory.empty':
    'No stock recorded here yet. Receiving a purchase order or a transfer creates the first count.',
  // Negative stock is kept as evidence, and says so rather than showing a
  // minus sign somebody has to interpret.
  'inventory.owes': '0 · owes {count}',
  'inventory.removeOne': 'Remove one',
  'inventory.addOne': 'Add one',
  'inventory.error.wholeUnits': 'Whole units only',
  'inventory.error.save': 'Could not save',
  'inventory.error.adjust': 'Could not adjust',

  // Files â the media library.
  'files.title': 'Files',
  'files.tab.all': 'All',
  'files.tab.archived': 'Archived',
  'files.search': 'Search files',
  'files.upload': 'Upload files',
  'files.failed': 'That did not work.',
  'files.kind.image': 'Images',
  'files.kind.document': 'Documents',
  'files.count.one': '{count} file',
  'files.count.many': '{count} files',
  // A library filtered to nothing looks identical to an empty one, so the two
  // empty states say different things on purpose.
  'files.empty.title': 'No files yet',
  'files.empty.body':
    'Upload an image or a document and it gets an address you can paste into a page, a product, or a theme.',
  'files.empty.search.title': 'No files match that search',
  'files.empty.archived.title': 'Nothing archived',
  'files.empty.archived.body':
    'Archived files are kept and keep working — anything already pointing at one still loads. Nothing here has been archived.',
  'files.empty.readOnly': 'Your seat can look at the library but not add to it.',
  'files.information': 'Information',
  'files.file': 'File',
  'files.exit': 'Back to files',
  'files.close': 'Close',
  'files.alt': 'Alt text',
  'files.alt.help':
    'What the file shows. Read aloud by screen readers and used when an image cannot load.',
  'files.restore': 'Restore',
  'files.archive': 'Archive',
  'files.delete': 'Delete',
  'files.archive.note':
    'Archiving keeps the file and its address working. Deleting removes the file itself, and anything already pointing at it will stop loading.',
  'files.filter.kind': 'Type',
  'files.filter.size': 'File size',
  'files.filter.usedIn': 'Used in',
  'files.filter.alt': 'Alt text',
  'files.kind.video': 'Videos',
  'files.size.small': 'Under 1 MB',
  'files.size.medium': '1 to 5 MB',
  'files.size.large': 'Over 5 MB',
  'files.usedIn.any': 'Anywhere',
  'files.usedIn.none': 'Nowhere',
  'files.usedIn.post': 'Blog posts',
  'files.usedIn.page': 'Pages',
  'files.usedIn.product': 'Products',
  'files.usedIn.collection': 'Collections',
  'files.usedIn.theme': 'Themes',
  'files.alt.present': 'Has alt text',
  'files.alt.missing': 'No alt text',
  'files.one': 'file',
  'files.many': 'files',
  'files.name': 'File name',
  'files.name.help': 'Only the name shown here changes. Links to this file keep working.',
  'files.column.date': 'Date added',
  'files.column.size': 'Size',
  'files.column.references': 'References',
  'files.references.one': '{count} place',
  'files.references.other': '{count} places',
  'files.show.grid': 'Show as grid',
  'files.show.list': 'Show as list',
  'chrome.back': 'Back',
  'files.selected': '{count} selected',
  'files.pageOf': 'Page {page} of {pages}',
  'files.empty.filtered.body': 'Clear the search or the filters to see every file.',
  'files.storage.used.one': '{used} stored',
  'files.storage.used.many': '{used} stored',
  'files.storage.of.one': '{used} of {quota} stored',
  'files.storage.of.many': '{used} of {quota} stored',
  'files.drop': 'Drop files to upload',
  'files.upload.limit': 'Up to {size} per file, or {video} for a video',
  'files.upload.summary': '{done} of {total} uploaded',
  'files.upload.summaryFailed': '{done} of {total} uploaded, {failed} failed',
  'files.upload.dismiss': 'Dismiss',
  'files.upload.retry': 'Try again',
  'files.upload.retryNamed': 'Try {name} again',
  'files.upload.progress': 'Uploading {name}',
  'files.upload.state.waiting': 'Waiting',
  'files.upload.state.sending': 'Uploading…',
  'files.upload.state.checking': 'Checking…',
  'files.upload.state.held': 'Waiting for the server. Continues by itself.',
  'files.upload.state.done': 'Uploaded',
  'files.unchecked.title': 'Not fully checked for a location',
  'files.unchecked.uploads': 'Not fully checked for a location: {names}',
  'files.unchecked.body':
    'Part of the file could not be read and was left as it is. It may still say where it was taken, or with which device. If that matters, save a new copy with a photo or video app and upload that instead.',
  'files.upload.network': 'The server could not be reached. Check your connection, then try again.',
  'files.upload.notKnown':
    'The connection was lost at the very end, so it is not known whether this file was stored. Reload the page and look for it before you send it again.',
  'files.upload.cancelled': 'The upload was cancelled.',
  'files.upload.tooMany': 'Only {count} files can be uploaded at once.',
  'files.upload.signedOut': 'Your session has ended. Sign in again.',
  'files.upload.otherStore':
    'Another store is open in this browser. Reload this page to return to this one.',
  'files.details': 'File details',
  'files.loading': 'Loading files',
  'files.openNamed': 'Open {name}',
  'files.open': 'Open file',
  'files.save': 'Save',
  'files.saved': 'Changes saved.',
  'files.cancel': 'Cancel',
  'files.discard': 'Discard changes',
  'files.discard.body': 'You have unsaved changes.',
  'files.copy': 'Copy link',
  'files.copy.named': 'Copy link to {name}',
  'files.copy.copied': 'Copied',
  'files.copy.refused': 'Could not copy',
  'files.replace': 'Replace',
  'files.replacing': 'Replacing…',
  'files.replaced': 'File replaced. Its address has not changed.',
  'files.replace.help':
    'The new file must be the same format. It appears everywhere this one is used.',
  'files.focal.help': 'Click the part to keep in view when the image is cropped.',
  'files.focal.at': 'Focal point at {x}% across and {y}% down. Use the arrow keys to move it.',
  'files.focal.unset': 'No focal point. Use the arrow keys to set one.',
  'files.focal.remove': 'Remove focal point',
  'files.used.title': 'Used in',
  'files.used.nowhere': 'Not used in any content we can see.',
  'files.used.checking': 'Checking where these files are used',
  'files.used.untitled': 'Untitled',
  'files.used.post': 'Blog post',
  'files.used.page': 'Page',
  'files.used.policy': 'Policy',
  'files.used.product': 'Product',
  'files.used.collection': 'Collection',
  'files.used.theme': 'Theme',
  'files.used.blog': 'Blog',
  'files.used.metaobject': 'Entry',
  'files.used.preferences': 'Online store preferences',
  'files.used.other': 'Other content',
  'files.deleteFiles': 'Delete files',
  'files.delete.titleOne': 'Delete this file?',
  'files.delete.title': 'Delete {count} files?',
  'files.delete.body': 'This cannot be undone.',
  'files.delete.usedTitle': 'These files are in use',
  'files.delete.usedBody': 'The places below will stop showing them.',
  'files.delete.someFailed': '{count} could not be deleted. Close this and try again.',
  'files.status.someFailed': '{count} could not be changed.',
  'files.picker.title': 'Select a file',
  'files.picker.titleMany': 'Select files',
  'files.picker.add': 'Select',
  'files.picker.addMany': 'Select {count} files',
  'files.picker.clear': 'Clear selection',
  'files.picker.empty': 'No files to choose from yet. Upload one to use it here.',
  'files.error.name': 'A file needs a name.',
  'files.error.empty': 'That file is empty.',
  'files.error.tooLarge': 'That file is over the {megabytes} MB limit.',
  'files.error.type': 'That kind of file cannot be stored here.',
  'files.error.heic':
    'HEIC images cannot be shown in most browsers. Save it as JPEG, then upload that.',
  'files.error.pixels': 'That image is over the {megapixels} megapixel limit.',
  'files.error.ratio':
    'That image is too long and thin. One side may be at most 100 times the other.',
  'files.error.svg': 'That SVG could not be read.',
  'files.error.quota': 'There is no room left for this file. Delete some files first.',
  'files.error.serverFull': 'The server has no room for new files. Nothing is wrong with yours, and there is nothing you need to change. Tell whoever runs this platform, then try again later.',
  'files.error.sameType': 'The new file must be the same format as the one it replaces.',
  'files.error.focalPoint': 'That focal point is not on the image.',
  'files.error.bulk': 'Choose between 1 and {count} files.',
  'files.error.missing': 'That file no longer exists.',
  'view.error.name': 'Give the view a name of 1 to {count} characters.',
  'view.error.name.taken': 'You already have a view with that name.',
  'view.error.query': 'That search cannot be saved as a view.',
  'view.error.long': 'That search is too long to save as a view.',
  'view.error.filter': 'This list cannot be filtered or sorted by “{field}”.',
  'view.error.tooMany': 'You can keep {count} views of a list. Delete one first.',
  'view.error.missing': 'That view no longer exists.',
  'view.error.conflict': 'This view was changed somewhere else. Reload the page, then try again.',
  'view.error.person': 'Only a signed-in person can save views.',
  'files.folder.error.name': 'Give the folder a name of 1 to {count} characters, without a slash.',
  'files.folder.error.taken': 'There is already a folder called “{name}” here.',
  'files.folder.error.missing': 'That folder no longer exists.',
  'files.folder.error.conflict': 'Someone else changed this folder. Reload the page, then try again.',
  'files.folder.error.changed': 'What is in this folder has changed, so nothing was deleted. Check it, then try again.',
  'files.folder.error.inside': 'A folder cannot be moved into itself.',
  'files.folder.error.full': 'A folder can hold {count} files and folders.',
  'files.folder.error.fullTree': 'A folder can hold {count} files and folders, counting the folders inside it.',
  'files.folder.error.tooMany': 'A store can have {count} folders.',
  'files.error.conflict': 'Someone else changed this file. Reload it, then try again.',

  // Shared chrome.
  'common.back': 'Back',

  'product.timeline.failed': 'That comment could not be saved.',
  'product.metafields.title': 'Custom fields',
  'product.metafields.none': 'This store has not defined any custom fields for products yet.',
  'product.metafields.save': 'Save custom fields',
  'product.metafields.saved': 'Custom fields saved',
  'product.metafields.failed': 'Those custom fields could not be saved.',
  'settings.general.languages': 'Published languages',
  'settings.general.languages.help':
    'The languages this store publishes in. What you write can be translated into each of them.',
  'product.translations.title': 'Translations',
  'product.translations.none':
    'This store publishes in {language} only. Add another language in Settings to translate this product.',
  /**
   * One sentence per entity rather than a noun interpolated into a shared one.
   *
   * French agrees the article with the noun's gender — ce produit, cette
   * collection, cet article — so a template with a `{entity}` hole produces
   * text no French speaker would write. Four short sentences are cheaper than
   * a grammar engine, and they are what a translator can actually work with.
   */
  'collection.translations.none':
    'This store publishes in {language} only. Add another language in Settings to translate this collection.',
  'page.translations.none':
    'This store publishes in {language} only. Add another language in Settings to translate this page.',
  'article.translations.none':
    'This store publishes in {language} only. Add another language in Settings to translate this post.',
  'product.translations.save': 'Save translations',
  'product.translations.saved': 'Translations saved',
  /**
   * What a renamed blog did to the addresses underneath it (**B62-004**).
   *
   * A blog's handle is the first segment of every post URL in it, so renaming
   * one in a language moves the index and every live post with it. The count
   * is the merchant's evidence that their old links were kept alive; the
   * second sentence is what they need when one was not, because a redirect
   * rule they wrote themselves already claimed that address and still wins.
   */
  'translation.address.fanOutWritten':
    'Translations saved. {written} old addresses now redirect to the new ones.',
  'translation.address.fanOutPartial':
    'Translations saved. {written} old addresses now redirect to the new ones; {skipped} were left alone because you already have a redirect for them.',
  'product.translations.failed': 'Those translations could not be saved.',
  'product.seo.save': 'Save search listing',
  'product.seo.saved': 'Search listing saved',
  'product.seo.failed': 'Could not save the search listing.',

  // Partner · client stores. An agency's own view of the merchants it works
  // for, plus the two ways it gets access: a development store it builds and
  // hands over, or a request a merchant approves. The handover copy carries the
  // consequence, because "hand to client" sounds reversible and is not.
  'partnerStores.empty.title.own': 'You have no stores yet',
  'partnerStores.open': 'Open',
  'partnerStores.dev.title': 'Build a development store',
  'partnerStores.dev.body':
    'Yours to work in without asking anybody.',
  'partnerStores.dev.action': 'Create development store',
  'partnerStores.dev.cancel': 'Cancel',
  'partnerStores.dev.name': 'Store name',
  'partnerStores.dev.address': 'Address',
  'partnerStores.dev.address.help':
    'Lowercase letters, digits and hyphens. This is the store’s URL.',
  'partnerStores.ask.notOffered':
    'Working in a client’s store, and handing a store over to a client, are not available yet. Your own stores are not affected.',
  'partnerStores.status.notUsable':
    'Not usable yet',
  'partnerStores.reach.notUsable':
    'The store approved you, but partners cannot enter a client’s store yet.',
  'partnerStores.reach.noSeat':
    'You have no access to this store. Its owner can give it to you.',

  // Partner · apps. The client secret line matters most: it is shown once and
  // a partner who dismisses it unsaved has to register the app again.
  'partnerApps.title': 'Apps',
  'partnerApps.empty.title': 'No apps yet',
  'partnerApps.empty.body':
    'An app is software you write that merchants install into their store.',
  'partnerApps.publish': 'Publish',
  'partnerApps.register.scopes': 'What it asks merchants for',
  'partnerApps.failed': 'Could not register that',
  'partnerApps.secret.title': 'Copy the client secret now',
  'partnerApps.field.name': 'Name',
  'partnerApps.field.handle': 'Handle',
  'partnerApps.field.handle.help': 'Lowercase letters, digits and hyphens.',
  'partnerApps.field.redirect': 'Redirect URL',
  'partnerApps.field.redirect.help':
    'Matched exactly, so register every callback you use. https, except on localhost.',

  // Partner · creating the organization. A signup flow, so every label is the
  // first thing a new partner reads about this platform.
  'createOrg.title': 'Create partner organization',
  'createOrg.agree':
    'I may act for this business, and I agree to open a {brand} partner organization for it',
  'createOrg.creating': 'Creating your partner organization',
  'createOrg.creating.sub': 'This takes a moment. Keep this page open.',
  'partner.profile.choose': 'Choose',
  'partner.profile.optional': '{field} (optional)',
  'partner.profile.jobTitle': 'Job title',
  'partner.profile.address1': 'Address 1',
  'partner.profile.address2': 'Address 2',
  'partner.profile.city': 'City',
  'partner.profile.postalCode': 'Zip/postal code',
  'partner.profile.contactEmail': 'Business email',
  'partner.profile.phone': 'Phone number',
  'partner.profile.linkedinUrl': 'LinkedIn',
  'partner.profile.facebookUrl': 'Facebook',
  'partner.settings.contact': 'Contact information',
  'partner.settings.contact.help': 'Only owners of this organization see this.',
  'partner.settings.contact.ownerOnly': 'Only an owner can see and change the contact information.',
  'partner.settings.agreedAt': 'Agreed to when the organization was created, on {date}.',
  'partner.error.required': 'Fill in this field.',
  'partner.error.tooLong': 'Use {max} characters or fewer.',
  'partner.error.characters': 'This has a character that cannot be used here. Type it again.',
  'partner.error.focus': 'Choose one of the answers.',
  'partner.error.country': 'Choose a country from the list.',
  'partner.error.region': 'Choose a state or region of this country.',
  'partner.error.email': 'Enter an email address like name@example.com.',
  'partner.error.phone': 'Enter a phone number with digits, such as +1 555 010 0199.',
  'partner.error.linkedin': 'Enter an address on linkedin.com that starts with https://.',
  'partner.error.facebook': 'Enter an address on facebook.com or fb.com that starts with https://.',
  'partner.error.changed':
    'Somebody changed these settings while you were typing. Copy what you need, then reload the page.',
  'partnerStart.signedInAs': 'Logged in as {email}.',
  'createOrg.back': 'Back',
  'createOrg.next': 'Next',
  'createOrg.notOwner': 'Not a business owner or manager?',
  'createOrg.joinTeam': 'Join an existing team',
  'createOrg.focus': 'Main focus',
  'createOrg.location': 'Where is your business located?',
  'createOrg.country': 'Country/region',
  'createOrg.state': 'State or region',
  'createOrg.contact': 'Add your business contact information',
  'createOrg.businessName': 'Business name',
  'createOrg.website': 'Website',
  'createOrg.website.placeholder': 'https://',

  // Product detail — the fields a merchant edits. `handle` carries the warning
  // about redirects because changing a URL silently is how links die.
  'product.field.title': 'Title',
  'product.field.description': 'Description',
  'product.field.price': 'Price',
  'product.field.compareAt': 'Compare-at price',
  'product.field.productType': 'Product type',
  'product.field.vendor': 'Vendor',
  'product.field.handle': 'Handle',
  'product.field.handle.help':
    'Changing this records a 301 automatically, so existing links keep working.',
  'product.field.status': 'Status',
  'product.field.onlineStore': 'Online Store',
  'product.metafields.category': 'Category metafields',

  // Variants — options and the combinations they produce.
  'variants.options.title': 'Options',
  'variants.options.add': 'Add option',
  'variants.options.save': 'Save options',
  'variants.options.discard': 'Discard',
  'variants.options.name': 'Option name',
  'variants.options.namePlaceholder': 'Size',
  'variants.options.addValue': 'Add a value',
  'variants.options.valuePlaceholder': 'Small',
  'variants.title': 'Variants',
  'variants.save': 'Save variants',
  'variants.column.variant': 'Variant',
  'variants.column.price': 'Price',
  'variants.column.available': 'Available',
  'variants.remove': 'Remove',
  'variants.failed': 'Could not save',

  // Two-step authentication. Every string here is about a moment that cannot be
  // repeated: recovery codes are shown once, and a merchant who dismisses them
  // without saving is locked out of their own shop.
  'twoStep.title': 'Two-step authentication',
  'twoStep.subtitle': 'A code from your phone as well as your password.',
  'twoStep.enrol.help':
    'Add this key to your authenticator app, then enter the six-digit code it shows.',
  'twoStep.codes.saved': 'I have saved them',
  'twoStep.codes.new': 'New recovery codes',
  'twoStep.codes.saveNow': 'Save these now',
  'twoStep.codes.warning':
    'This is the only time these codes are shown. Each one works once, and they are how you get in if you lose your phone.',
  'twoStep.on': 'On',
  'twoStep.off': 'Off',
  'twoStep.codes.issue': 'Issue new codes',
  'twoStep.turnOn': 'Turn on',
  'twoStep.turnOff': 'Turn off',
  'twoStep.turnOff.help': 'Enter your password to turn two-step off.',
  'twoStep.codes.new.help': 'Enter your password to issue new recovery codes. The old ones stop working.',
  'twoStep.cancel': 'Cancel',
  'twoStep.field.code': 'Six-digit code',
  'twoStep.field.password': 'Current password',

  // Request refusals — **B28-STD-002 / R32**. The API sends a `reason` and
  // `params`; these are what a screen renders from them. The English here is a
  // TRANSLATION of the refusal, not the refusal itself, which is the whole
  // point: improving this wording cannot break a client.
  'request.status.notMutable': 'A {status} request cannot be changed.',
  'blog.title.required': 'A blog needs a title — it is the heading readers see.',
  'blog.title.tooLong': 'That title is longer than {max} characters.',
  'blog.handle.taken': 'Another blog already lives at {handle}.',
  'blog.commentPolicy.unknown': 'Choose whether comments are disabled, moderated or open.',
  'blog.move.sameBlog': 'Choose a different blog to move the posts to.',
  'blog.delete.hasPost': 'This blog still has 1 post. Move it to another blog or delete it first.',
  'blog.delete.hasPosts': 'This blog still has {count} posts. Move them to another blog or delete them first.',
  'blog.conflict': 'Someone else changed this blog. Reload it before saving again.',
  'blogPost.conflict': 'Someone else changed this post. Reload it before saving again.',
  'content.choice.invalid': 'Answer yes or no.',
  'content.field.unknown': '“{field}” can’t be saved here. Nothing was changed.',
  'content.list.invalid': 'That needs to be a list. Nothing was changed.',
  'content.pageStatus.separate': 'Show or hide the page as its own step. Saving its content doesn’t change who can see it.',
  'content.pageStatus.invalid': 'Choose visible or hidden.',
  'content.templateSuffix.invalid': 'A template name may only contain letters, digits, hyphens and underscores.',
  'content.publishDate.invalid': 'That date could not be read. Choose a date and a time.',
  'blogPost.blog.missing': 'That blog no longer exists. Choose another one.',
  'blogPost.author.unknown': 'That person does not work on this store.',
  'blogPost.image.unknown': 'Choose an image from this store’s files.',
  'blogPost.tag.tooLong': 'A tag may be {max} characters or fewer.',
  'blogPost.tags.tooMany': 'A post may have {max} tags or fewer.',
  'blogPost.bulk.action': 'Choose an action, and a tag if the action needs one.',
  'blogPost.bulk.size': 'Choose between 1 and {max} posts.',
  'blogPost.visibility.unknown': 'Choose visible, hidden or scheduled.',
  // Blog comments
  'comments.title': 'Comments',
  'comments.singular': 'comment',
  'comments.plural': 'comments',
  'comments.manage': 'Manage comments',
  'comments.views.all': 'All',
  'comments.status.pending': 'Not approved',
  'comments.status.published': 'Approved',
  'comments.status.spam': 'Spam',
  'comments.status.removed': 'Removed',
  'comments.column.comment': 'Comment',
  'comments.column.author': 'Author',
  'comments.column.post': 'Blog post',
  'comments.column.status': 'Status',
  'comments.column.date': 'Date',
  'comments.author.withEmail': '{name} ({email})',
  'comments.action.approve': 'Approve',
  'comments.action.spam': 'Mark as spam',
  'comments.action.notSpam': 'Unmark as spam',
  'comments.action.delete': 'Delete comments',
  'comments.action.deleteOne': 'Delete comment',
  'comments.delete.title.one': 'Delete this comment?',
  'comments.delete.title.many': 'Delete {count} comments?',
  'comments.delete.body': 'This can’t be undone. The comment and its author’s details are erased.',
  'comments.delete.confirm': 'Delete',
  'comments.delete.cancel': 'Cancel',
  'comments.failed': 'That change could not be saved.',
  'comments.conflict': 'Someone else changed this comment. Reload the page to see its current status.',
  'comments.partial': '{failed} of {total} comments could not be changed. They may already have been deleted.',
  'comments.done.approve': 'Comment approved. It is now visible on your blog.',
  'comments.done.spam': 'Comment marked as spam. It is not visible on your blog.',
  'comments.done.notSpam.pending': 'No longer spam. Approve the comment to show it on your blog.',
  'comments.done.notSpam.published': 'No longer spam. The comment is visible on your blog.',
  'comments.detail.title': 'Comment by {name}',
  'comments.detail.viewPost': 'View on your blog',
  'comments.detail.openPost': 'Open blog post',
  'comments.detail.postDeleted': 'This post is no longer available.',
  'comments.detail.browser': 'Browser',
  'comments.detail.history': 'History',
  'comments.check.title': 'Automatic spam check',
  'comments.check.none': 'Nothing suspicious was found.',
  'comments.check.spam': 'Moved to Spam automatically: {score} points, and {threshold} or more is spam.',
  'comments.check.clear': 'Not treated as spam: {score} points, and {threshold} or more is spam.',
  'comments.check.line': '{reason} (+{points})',
  'comments.check.rule.honeypot': 'A hidden field that people cannot see was filled in',
  'comments.check.rule.fast': 'Sent within three seconds of the page being shown',
  'comments.check.rule.links': 'Links in the comment: {count}',
  'comments.check.rule.onlyLinks': 'The comment is only links',
  'comments.check.rule.markup': 'Contains link code',
  'comments.check.rule.nameLink': 'The name contains a link',
  'comments.check.rule.phrases': 'Phrases common in spam: {count}',
  'comments.check.rule.repeated': 'Same text on other posts in the last 7 days: {count}',
  'comments.check.rule.sender': 'Comments from the same address marked as spam in the last 30 days: {count}',
  'comments.history.visitor': 'Submitted by the visitor',
  'comments.history.changed': 'Changed from {from} to {to}',
  'error.page.comments': 'Comments',
  'error.resource.comments': 'comments',
  'error.resource.comment': 'this comment',

  'blogs.title': 'Blogs',
  'blogs.singular': 'blog',
  'blogs.plural': 'blogs',
  'blogs.column.address': 'Address',
  'blogs.manage': 'Manage blogs',
  'blogs.empty.title': 'No blogs yet',
  'blogs.empty': 'The first one is also created when you write a post.',
  'blogs.field.title': 'Title',
  'blogs.field.handle': 'Handle',
  'blogs.field.handle.help':
    'A blog lives at /blogs/{handle}. Moving it is a URL change and is not editable here yet.',
  'blogs.save': 'Save blog',
  'blogs.saved': 'Blog saved',
  'blogs.failed': 'That blog could not be saved.',
  'blogs.posts': 'Blog posts',
  'blog.translations.none':
    'This store publishes in {language} only. Add another language in Settings to translate this blog.',
  'policy.notWritten':
    'That policy has not been written yet — write it before translating it.',
  /**
   * The six kinds, so a screen can name one in the reader's own language
   * (**B57-005**). A refusal's params carry the KIND; the sentence above says
   * "that policy" rather than interpolating a name, because French would need
   * the article to agree with a noun the platform does not know at build time.
   */
  'policy.kind.refund': 'Refund policy',
  'policy.kind.privacy': 'Privacy policy',
  'policy.kind.terms_of_service': 'Terms of service',
  'policy.kind.shipping': 'Shipping policy',
  'policy.kind.subscription': 'Subscription policy',
  'policy.kind.contact': 'Contact information',
  'policy.translations.none':
    'This store publishes in {language} only. Add another language in Settings to translate this policy.',
  'settings.policies.translations': 'Translations',
  'settings.policies.field.title': 'Title',
  'settings.policies.field.body': 'Body',
  'translation.locale.notPublished':
    'This store does not publish in {locale}. Add it in Settings before translating into it.',
  'translation.locale.isSource': '{locale} is the language this record is already written in.',
  'translation.field.notTranslatable': '{field} is not a field this record can be translated in.',
  'request.status.transitionNotAllowed': 'A request cannot move from {from} to {to}.',
  'request.status.cannotSendQuote': 'A {status} request cannot be quoted.',
  /**
   * The three `canAccept` / `canSendQuote` refusals (**B60-004**).
   *
   * Each says what happened AND what to do next, because these three arrive on
   * a screen where the merchant is mid-task: one is the wrong request, one has
   * run out of time, and one just needs prices typed in.
   */
  /**
   * The two the request screen itself needs (**B60-004**).
   *
   * `failed` is the fallback for a refusal that has no key yet — it should read
   * as "something went wrong here", not as an explanation it cannot give. The
   * conflict wrapper keeps the refusal's own sentence and adds what to do.
   */
  'requests.failed': 'That did not work.',
  'requests.conflict': '{detail} Reload to see the current version.',
  'request.status.notQuoted': 'A {status} request cannot be accepted — only a quoted one can.',
  'request.quote.expired': 'This quote has expired. Send a new one to accept it.',
  'request.lines.notAllPriced':
    '{unpriced} line(s) still need a price before the quote can be sent.',
  'request.contact.required': 'Add a customer or a contact email address.',
  'request.lines.required': 'A submitted request needs at least one line.',
  'request.lines.tooMany': 'A request can hold at most {max} lines.',
  'request.lines.duplicateProduct':
    'That product is already on this request — change its quantity instead.',
  'request.lines.unknownLine': 'That line is not on this request.',
  'request.lines.quantityWhole': 'The quantity for “{title}” must be a whole number, at least 1.',
  'request.lines.quantityImplausible': 'The quantity for “{title}” is larger than {max}.',
  'request.lines.currencyMismatch': '“{title}” is priced in {priced}, not {expected}.',
  'request.lines.quoteCurrencyMismatch': 'The quote for “{title}” must be in {expected}.',
  'request.lines.negativePrice': '“{title}” cannot have a negative price.',
  'request.lines.negativeQuote': 'The quote for “{title}” cannot be negative.',
  'request.quoteExpiresAt.required':
    'A quote needs an expiry date — an open-ended quote is a price list.',
  'request.price.malformed': 'A price must look like { amount: "19.99", currency: "USD" }.',
  // An app's own words, passed through. There is nothing to translate: a
  // generic sentence here would replace the specific reason a merchant needs.
  'request.quote.blockedByApp': '{reason}',

  // The statuses themselves, so a screen can localise a `{status}` parameter
  // rather than interpolating the raw value into a translated sentence.
  'request.status.draft': 'draft',
  'request.status.submitted': 'submitted',
  'request.status.quoted': 'quoted',
  'request.status.accepted': 'accepted',
  'request.status.declined': 'declined',
  'request.status.expired': 'expired',
  'request.status.cancelled': 'cancelled',

  // --- theme library and editor (lane themes)
  'themes.library.drafts': 'Draft themes',
  'themes.library.draft': 'Draft',
  'themes.library.noDrafts': 'No draft themes. Duplicate your live theme to try changes without showing them to visitors.',
  'themes.library.noThemes': 'This store has no themes yet. Upload one to give it a website.',
  'themes.library.savedAt': 'Last saved {date}',
  'themes.library.edit': 'Edit theme',
  'themes.library.more': 'More actions',
  'themes.library.moreFor': 'More actions for {name}',
  'themes.library.preview': 'Preview',
  'themes.library.viewStore': 'View store',
  'themes.library.rename': 'Rename',
  'themes.library.duplicate': 'Duplicate',
  'themes.library.download': 'Download theme file',
  'themes.library.delete': 'Delete',
  'themes.library.copyOf': 'Copy of {name}',
  'themes.library.renameTitle': 'Rename theme',
  'themes.library.name': 'Theme name',
  'themes.library.publishTitle': 'Publish {name}?',
  'themes.library.publishBody': '{name} becomes your live theme straight away. {live} will move to your draft themes with its changes kept.',
  'themes.library.publishFirst': '{name} becomes your live theme straight away.',
  'themes.library.deleteTitle': 'Delete {name}?',
  'themes.library.deleteBody': 'This cannot be undone. Download the theme file first if you may need it again.',
  'themes.library.published': '{name} is now live.',
  'themes.library.renamed': 'Theme renamed.',
  'themes.library.duplicated': '{name} was added to your draft themes.',
  'themes.library.deleted': '{name} was deleted.',
  'themes.library.working': 'Working…',
  'themes.upload.body': 'Choose a ZIP file smaller than 50 MB. Unpacked, it may hold 100 MB and 5,000 files, none over 20 MB. The theme is checked, then added to your drafts. Visitors see nothing until you publish it.',
  'themes.upload.choose': 'Upload ZIP file',
  'themes.upload.sending': 'Uploading… {percent}%',
  'themes.upload.checking': 'Checking and adding the theme…',
  'themes.upload.done': '{name} was added to your draft themes ({count} files).',
  'themes.upload.warnings': 'Advisory notes from the check: {count}. The theme works.',
  'themes.upload.otherNotes': 'Other advisory notes from the check: {count}.',
  'themes.upload.refused': 'This theme was not added',
  'themes.error.generic': 'That did not work. Try again.',
  'themes.error.unreachable': 'The server did not answer. Check your connection and try again.',
  'themes.upload.notKnown':
    'The connection was lost at the very end, so it is not known whether this theme was added. Reload the page and look for it before you send it again.',
  'themes.error.notFound': 'That theme no longer exists. Reload the page.',
  'themes.error.nameRequired': 'Give the theme a name.',
  'themes.error.nameTooLong': 'A theme name can have at most 50 characters.',
  'themes.error.isLive': 'The live theme cannot be deleted. Publish another theme first.',
  'themes.error.tooLarge': 'That file is 50 MB or larger. A theme must be smaller than 50 MB.',
  'themes.error.wouldBreak': 'Some pages would stop working, so nothing was changed:',
  'themes.error.nothingToSave': 'There is nothing to save.',
  'themes.error.templateExists': 'This theme already has a template with that name.',
  'themes.error.invalid': 'That value is not allowed here.',
  'themes.error.limit': 'This section or template already has as many as it allows.',
  'themes.error.notHere': 'That section cannot be used here.',
  'themes.error.forbidden': 'You do not have permission to change themes.',
  'themes.editor.exit': 'Exit',
  'themes.editor.tab.sections': 'Sections',
  'themes.editor.tab.settings': 'Theme settings',
  'themes.editor.createTemplate': 'Create template',
  'themes.editor.createTemplate.type': 'Page type',
  'themes.editor.createTemplate.name': 'Name',
  'themes.editor.createTemplate.basedOn': 'Based on',
  'themes.editor.createTemplate.create': 'Create template',
  'themes.editor.template.default': 'Default {type}',
  'themes.editor.template.alternate': '{type}: {name}',
  'themes.editor.template.code': '{name} (code)',
  'themes.editor.type.index': 'Home page',
  'themes.editor.type.product': 'Products',
  'themes.editor.type.collection': 'Collections',
  'themes.editor.type.listCollections': 'Collections list',
  'themes.editor.type.giftCard': 'Gift card',
  'themes.editor.type.page': 'Pages',
  'themes.editor.type.cart': 'Cart',
  'themes.editor.type.blog': 'Blogs',
  'themes.editor.type.article': 'Blog posts',
  'themes.editor.type.entry': 'Entries',
  'themes.editor.type.entryList': 'Entry lists',
  'themes.editor.type.search': 'Search',
  'themes.editor.type.password': 'Password',
  'themes.editor.type.notFound': '404 page',
  'themes.editor.previewing': 'Previewing',
  'themes.editor.mobile': 'Mobile preview',
  'themes.editor.desktop.short': 'Desktop',
  'themes.editor.mobile.short': 'Mobile',
  'themes.editor.undo': 'Undo',
  'themes.editor.redo': 'Redo',
  'themes.editor.save': 'Save',
  'themes.editor.saved': 'Saved',
  'themes.editor.unsaved': 'Unsaved changes',
  'themes.editor.discardTitle': 'Discard unsaved changes?',
  'themes.editor.discardBody': 'Every change since the last save is removed, on every template of this theme.',
  'themes.editor.keepEditing': 'Keep editing',
  'themes.editor.templateArea': 'Template',
  'themes.editor.codeOnly': 'This template is written in code, so it has no sections to arrange.',
  'themes.editor.noThemeSettings': 'This theme has no settings.',
  'themes.editor.addSectionTo': 'Add section',
  'themes.editor.addBlockTo': 'Add block',
  'themes.editor.hide': 'Hide {name}',
  'themes.editor.show': 'Show {name}',
  'themes.editor.removeSection': 'Remove section',
  'themes.editor.removeBlockLong': 'Remove block',
  'themes.editor.noSettings': 'There is nothing to configure here.',
  'themes.editor.select': 'Select a section or block to change it. You can also click it in the preview.',
  'themes.editor.conflictBody': 'Your last change was not applied, and is still in its field. Copy it, reload to see the latest version, then make it again.',
  'themes.editor.held': 'Some settings are not saved. What you typed is still in them, with the reason below each one.',
  'themes.editor.heldShow': 'Show the first one',
  'themes.editor.reload': 'Reload the editor',
  'themes.editor.unreadableBody': 'These cannot be configured because their schema is not valid: {names}. The rest of the theme works.',
  'themes.editor.noPreview': 'This template cannot be previewed',
  'themes.editor.noPreviewBody': 'Customer account pages need somebody signed in. You can still edit the template.',
  'themes.editor.needs.title': 'Nothing to preview yet',
  'themes.editor.needs.product': 'Create a product to see it here.',
  'themes.editor.needs.collection': 'Create a collection to see it here.',
  'themes.editor.needs.page': 'Create a page to see it here.',
  'themes.editor.needs.blog': 'Create a blog to see it here.',
  'themes.editor.needs.article': 'Create a blog post to see it here.',
  'themes.editor.needs.entry': 'Publish an entry of a content type that has pages to see it here.',
  'themes.editor.needs.create': 'Create',
  'themes.editor.referencesCut': 'This page shows less than its theme asks for. Visitors see the same.',
  'themes.editor.referencesCut.perPage': 'It shows up to {max} different entries and files.',
  'themes.editor.referencesCut.depth': 'It follows entries inside entries up to {max} levels.',
  'themes.editor.referencesCut.shown':
    'Its lists show up to {max} items together, and an item counts each time it is shown.',
  'themes.editor.referencesCut.unpaged': 'A list without pages shows its first {max} entries.',
  'themes.editor.referencesCut.named': 'It looks up at most {max} entries and {max} content types by name.',
  'themes.editor.hiddenSample': 'Only you can see this record. It is not published yet.',
  'themes.publishAnyway': 'Publish anyway',
  'themes.error.hasErrors': 'Parts of this theme cannot be shown',
  'themes.error.hasErrorsBody': 'Visitors would see the page without them, and no message. Correct these files and upload the theme again, or publish it as it is.',
  'themes.editor.partsBroken': 'Parts of this page cannot be shown',
  'themes.editor.partBroken': 'This part cannot be shown. Visitors see nothing here. {what}',
  'themes.problem.at': '{file}, line {line}: {what}',
  'themes.problem.notClosed': '{tag} is never closed.',
  'themes.problem.stray': '“{tag}” has nothing to close.',
  'themes.problem.unknownTag': 'The tag “{tag}” does not exist here.',
  'themes.problem.unknownFilter': 'The filter “{filter}” does not exist here.',
  'themes.problem.missingFile': 'The file {file} is missing.',
  'themes.problem.unreadable': 'This line cannot be read ({detail}).',
  'themes.problem.failed': 'It stopped with an error ({detail}).',
  'themes.problem.json': 'This is not valid JSON.',
  'themes.file.image.choose': 'Choose picture',
  'themes.file.image.change': 'Change picture',
  'themes.file.image.missing': 'This picture is no longer in Files. Choose another one.',
  'themes.file.video.choose': 'Choose video',
  'themes.file.video.change': 'Change video',
  'themes.file.video.missing': 'This video is no longer in Files. Choose another one.',
  'themes.file.alt': 'Alt text: {alt}',
  'themes.file.editPicture': 'Edit alt text and focal point',
  'themes.file.edit': 'Edit details',
  'themes.file.remove': 'Remove',
  'themes.file.address': 'Use a web address',
  'themes.editor.fontFamily': 'Font family',
  'themes.editor.colorOf': '{label}: choose a color',
  'themes.picker.close': 'Close',
  'themes.picker.clear': 'Clear',
  'themes.picker.searching': 'Searching…',
  'themes.picker.loading': 'Loading…',
  'themes.picker.of': '{count} of {limit}',
  'themes.picker.full': 'You have added as many as this section takes ({limit}).',
  'themes.picker.earlier': 'Move {name} earlier',
  'themes.picker.later': 'Move {name} later',
  'themes.picker.remove': 'Remove {name}',
  'themes.picker.product.search': 'Search products by name or handle',
  'themes.picker.product.none': 'This store has no products yet.',
  'themes.picker.product.noMatch': 'No products match “{term}”.',
  'themes.picker.product.add': 'Add product',
  'themes.picker.collection.search': 'Search collections by name or handle',
  'themes.picker.collection.none': 'This store has no collections yet.',
  'themes.picker.collection.noMatch': 'No collections match “{term}”.',
  'themes.picker.collection.add': 'Add collection',
  'themes.picker.page.search': 'Search pages by title or handle',
  'themes.picker.page.none': 'This store has no pages yet.',
  'themes.picker.page.noMatch': 'No pages match “{term}”.',
  'themes.picker.page.add': 'Add page',
  'themes.picker.blog.search': 'Search blogs by title or handle',
  'themes.picker.blog.none': 'This store has no blogs yet.',
  'themes.picker.blog.noMatch': 'No blogs match “{term}”.',
  'themes.picker.blog.add': 'Add blog',
  'themes.picker.article.search': 'Search blog posts by title or handle',
  'themes.picker.article.none': 'This store has no blog posts yet.',
  'themes.picker.article.noMatch': 'No blog posts match “{term}”.',
  'themes.picker.article.add': 'Add blog post',
  'themes.picker.menu.search': 'Search menus by title or handle',
  'themes.picker.menu.none': 'This store has no menus yet.',
  'themes.picker.menu.noMatch': 'No menus match “{term}”.',
  'themes.picker.menu.add': 'Add menu',
  // Pickers and connected settings of the theme editor.
  'themes.picker.choose': 'Choose',
  'themes.picker.change': 'Change',
  'themes.picker.nothing': 'Nothing chosen',
  'themes.picker.failed': 'The search failed. Try again.',
  'themes.picker.closedType': 'Hidden from themes',
  'themes.picker.product.missing':
    'This store has no such product: it was deleted or renamed. The page leaves it out.',
  'themes.picker.collection.missing':
    'This store has no such collection: it was deleted or renamed. The page leaves it out.',
  'themes.picker.page.missing':
    'This store has no such page: it was deleted or renamed. The section leaves it out.',
  'themes.picker.blog.missing':
    'This store has no such blog: it was deleted or renamed. The page leaves it out.',
  'themes.picker.article.missing':
    'This store has no such blog post: it was deleted or renamed. The page leaves it out.',
  'themes.picker.menu.missing':
    'This store has no such menu: it was deleted or renamed. The page leaves it out.',
  'themes.picker.entry.label': 'Entry',
  'themes.picker.entry.search': 'Search entries by name or handle',
  'themes.picker.entry.none': 'This content type has no entries yet.',
  'themes.picker.entry.noMatch': 'No entries match “{term}”.',
  'themes.picker.entry.add': 'Add entry',
  'themes.picker.entry.missing':
    'This content type has no such entry: it was deleted or renamed. The page leaves it out.',
  'themes.picker.entry.noType':
    'The theme does not say which content type this takes, so nothing can be chosen.',
  'themes.picker.entry.typeMissing':
    'The theme asks for the content type “{type}”, which this store does not have.',
  'themes.picker.contentType.label': 'Content type',
  'themes.picker.contentType.search': 'Search content types by name or key',
  'themes.picker.contentType.none': 'This store has no content types yet.',
  'themes.picker.contentType.noMatch': 'No content types match “{term}”.',
  'themes.picker.contentType.add': 'Add content type',
  'themes.picker.contentType.missing':
    'This store has no such content type any more. The page leaves this section out.',
  'themes.picker.field.label': 'Field',
  'themes.picker.field.search': 'Search fields by name or key',
  'themes.picker.field.none': 'There is no field that fits here.',
  'themes.picker.field.noMatch': 'No fields match “{term}”.',
  'themes.picker.field.add': 'Add field',
  'themes.picker.field.missing':
    'This field was deleted, or its key was changed. The page leaves it out.',
  'themes.picker.field.typeFirst': 'Choose a content type first.',
  'themes.picker.field.noType':
    'Choose an entry to preview first: its content type decides which fields there are.',
  'themes.editor.previewing.any': 'The first one that fits',
  'themes.connect.open': 'Connect to a field',
  'themes.connect.title': 'Connect “{name}” to a field',
  'themes.connect.about':
    'The setting then shows what the field holds, on every page. While the field is empty, it shows what you set here before.',
  'themes.connect.where': 'Take the field from',
  'themes.connect.from.article': 'This page’s blog post',
  'themes.connect.from.page': 'This page',
  'themes.connect.from.blog': 'This page’s blog',
  'themes.connect.from.product': 'This page’s product',
  'themes.connect.from.collection': 'This page’s collection',
  'themes.connect.from.entry': 'This page’s entry',
  'themes.connect.from.named': 'An entry you choose',
  'themes.connect.shows': 'Shows a field',
  'themes.connect.whileEmpty': 'While the field is empty: {value}',
  'themes.connect.change': 'Change field',
  'themes.connect.disconnect': 'Disconnect',
  'themes.connect.elsewhere':
    'This template’s pages have no such record, so the field is always empty here.',
  'themes.connect.entryMissing': 'This entry was deleted or renamed. The fixed value is shown instead.',
  'themes.connect.entryHidden': 'This entry is not published, so visitors see the fixed value.',
  'themes.connect.fieldMissing':
    'This field was deleted, hidden from themes or changed to a kind that does not fit. The fixed value is shown instead.',
  'themes.error.connectTheme':
    'Theme settings cannot show a field. Connect a setting of a section instead.',
  'themes.error.connectMax': 'A template can show {max} fields in its settings at most.',
  'themes.error.setting.connectMax': '“{setting}” can show {max} fields at most.',
  'themes.error.setting.connectAlone': '“{setting}” shows one field, with nothing before or after it.',
  'contentType.listTemplateSuffix': 'Template of the list page',
  'contentType.listTemplateSuffix.help': 'Templates come from the live theme.',
  'contentType.listTemplateSuffix.none': 'The default for this content type',
  'contentType.listTemplateSuffix.missing': '{name} (not in the live theme)',
  'contentType.listTemplateSuffix.gone':
    'The live theme has no template of this name, so the list uses the default.',
  // --- end theme library and editor

  // Themes — the library and the editor. The strings that carry weight are the
  // ones about what CUSTOMERS see: a draft is invisible to them, and publishing
  // is the only action on either screen that changes a live shop.
  'themes.import': 'Import theme',
  'themes.import.file': 'Choose file',
  'themes.library.publishNobody': 'Your store is private and has no password, so nobody will see the theme yet.',
  'themes.library.publishPrivate': 'Your store is private, so only people with its password will see the theme.',
  'themes.editor.window': 'Edit {name}',
  'themes.editor.active': 'Active',
  'themes.editor.inspector': 'Preview inspector',
  'themes.editor.expand': 'Show the blocks of {name}',
  'themes.editor.collapse': 'Hide the blocks of {name}',
  'themes.editor.partName': 'Name',
  'themes.editor.up': 'Move up',
  'themes.editor.down': 'Move down',
  'themes.editor.drag': 'Move {name}: drag it, or use the up and down arrow keys',
  'themes.editor.moved': '{name} is now {position} of {total}.',
  'themes.editor.split': 'Height of the settings',
  'themes.add.searchSections': 'Search sections',
  'themes.add.searchBlocks': 'Search blocks',
  'themes.add.noMatch': 'Nothing matches “{term}”.',
  'themes.add.full': 'This section holds {max} blocks at most.',
  'themes.error.partName': 'Give it a name.',
  'themes.keys.title': 'Keyboard shortcuts',
  'themes.keys.group.general': 'General',
  'themes.keys.group.tools': 'Tools',
  'themes.keys.group.parts': 'Sections and blocks',
  'themes.keys.undo': 'Undo',
  'themes.keys.redo': 'Redo',
  'themes.keys.save': 'Save',
  'themes.keys.help': 'See all shortcuts',
  'themes.keys.inspector': 'Preview inspector',
  'themes.keys.device': 'Mobile preview',
  'themes.keys.sections': 'Sections',
  'themes.keys.settings': 'Theme settings',
  'themes.keys.toggle': 'Hide or show',
  'themes.keys.remove': 'Remove',
  'themes.keys.previous': 'Select the previous one',
  'themes.keys.next': 'Select the next one',
  'themes.keys.open': 'Go to its settings',
  'themes.keys.expand': 'Expand all sections',
  'themes.keys.collapse': 'Collapse all sections',
  'preferences.sharing.heading': 'Social sharing image and SEO',
  'themes.title': 'Themes',
  'themes.add.title': 'Add a theme',
  'themes.live': 'Live',
  'themes.notLive': 'Not live',
  'themes.customise': 'Customise',
  'themes.publish': 'Publish',
  'themes.onlyOne': 'Every theme on this store is live or there are no others yet.',
  'themes.loadFailed': 'Could not load themes',
  'themes.stopped.title': 'Some pages can’t be shown',
  'themes.stopped.body':
    'With your live theme, visitors see the last working copy of the page, or an error if there isn’t one. Fix the file and the page comes back by itself.',
  'themes.stopped.time': '{theme}: {template} took too long to render.',
  'themes.stopped.memory': '{theme}: {template} used too much memory.',
  'themes.stopped.size': '{theme}: {template} makes a page that is too large.',
  'themes.stopped.crash': '{theme}: {template} stopped the page from being rendered.',
  'themes.stopped.where': 'It was in {where}.',
  'themes.editor.openFailed': 'The editor could not open',
  'themes.editor.chooseSection': 'Choose a section on the left to configure it.',
  'themes.editor.noSchema.lead': 'This theme has no schema for',
  'themes.editor.noSchema.tail': 'so there is nothing to configure.',
  'themes.editor.dirty': 'Unsaved changes. Customers still see the published theme.',
  'themes.editor.discard': 'Discard',
  'themes.editor.discardFailed': 'Those changes could not be discarded.',
  'themes.editor.hidden': 'Hidden',
  'themes.editor.noSections': 'This theme offers no sections for this template.',
  'themes.editor.blocks': 'Blocks',
  'themes.editor.publishFailed':
    'Publishing failed. Your changes are still saved as a draft.',
  'themes.editor.conflict': 'Someone else edited this template',
  'themes.editor.unreadable': 'Some sections could not be read',
  'themes.editor.template': 'Template',
  'themes.editor.preview': 'Storefront preview',
  'themes.editor.updatingPreview': 'Updating the preview',
  'themes.editor.addSection': 'Add a section',
  'themes.editor.addBlock': 'Add a block',
  'themes.editor.moveUp': 'Move block up',
  'themes.editor.moveDown': 'Move block down',
  'themes.editor.removeBlock': 'Remove block',
  'themes.notPublished': 'Not published',
  'themes.remove': 'Remove',
  'themes.editor.unknownSetting.lead': 'This theme uses a',
  'themes.editor.unknownSetting.tail':
    'setting, which this editor shows as plain text for now.',
  'themes.partner.subtitle': 'Themes this organization offers to merchants',
  'themes.partner.empty.title': 'No theme listings',
  'themes.partner.empty.body':
    'Theme listing is not part of this install yet. Nothing has been submitted, and there is no review queue for it to sit in.',

  // Settings sections — the heading of every settings page, and the nav that
  // reaches them. Keyed by SECTION rather than assembled from the URL slug, so
  // a translator sees a list of page names instead of guessing at identifiers.
  // An unknown section still falls back to its slug, which is a visible
  // identifier rather than a blank heading.
  'settings.section.general': 'General',
  'settings.section.plan': 'Plan',
  'settings.section.billing': 'Billing',
  'settings.section.payments': 'Payments',
  'settings.section.checkout': 'Checkout',
  'settings.section.customer_accounts': 'Customer accounts',
  'settings.section.shipping': 'Shipping and delivery',
  'settings.section.taxes': 'Taxes and duties',
  'settings.section.locations': 'Locations',
  'settings.section.markets': 'Markets',
  'settings.section.apps': 'Apps',
  'settings.section.sales_channels': 'Sales channels',
  'settings.section.domains': 'Domains',
  'settings.section.customer_events': 'Customer events',
  'settings.section.notifications': 'Notifications',
  'settings.section.custom_data': 'Metafields and metaobjects',
  'settings.section.languages': 'Languages',
  'settings.section.privacy': 'Customer privacy',
  'settings.section.policies': 'Policies',
  'settings.section.organization-details': 'Organization',
  'settings.section.organization-account': 'Users',

  // Where a setting's value came from. The distinction is the point of the
  // badge: "set for this store" and "the module default" look identical on
  // screen until something changes underneath one of them.
  'settings.source.store': 'Set for this store',
  'settings.source.platform': 'Inherited from the platform default',
  'settings.source.environment': 'Set by this deployment',
  'settings.source.default': 'The module default',
  'settings.notStored': 'Not stored yet — no module declares this setting.',
  'settings.resetInherited': 'Reset to inherited',
  'settings.saveFailed.title': 'Could not save',
  'settings.saveFailed': 'Could not save this setting',

  // Partner access — an agency inside a merchant's store. Every string here is
  // about WHO decided: access is granted by the merchant, at the level they
  // choose, and the removal reason is kept so a later argument has a record.
  'partnerAccess.title': 'Partner access',
  'partnerAccess.notOffered':
    'Giving a partner access to this store is not available yet.',
  'partnerAccess.status.notUsable':
    'Not usable yet',
  'partnerAccess.opensNothing':
    'Approved, but it opens nothing yet. Remove it if you no longer want it.',
  'partnerAccess.asked':
    'Asked for access. It cannot be granted yet.',
  'partnerAccess.failed.title': 'Could not complete that',
  'partnerAccess.empty': 'No partner has access to this store, and none has asked.',
  'partnerAccess.status.requested': 'Requested',
  'partnerAccess.builtThisStore': 'Built this store',
  'partnerAccess.removed': 'Access removed',
  'partnerAccess.hasFull': 'Full access to this store',
  'partnerAccess.permissions.one': '1 permission',
  'partnerAccess.permissions.many': '{count} permissions',
  'partnerAccess.remove': 'Remove',
  'partnerAccess.removedByStore': 'Access removed by the store.',
  'partnerAccess.reason': 'Reason for removing access',
  'partnerAccess.reason.help':
    'Recorded against the partner, so a later question about why they lost access has an answer.',

  // Staff
  'staff.title': 'Staff',
  'staff.subtitle':
    'People with a login for this store. What each can do comes from their roles.',
  'staff.empty': 'Nobody has been given access to this store yet.',
  'staff.person.account': 'Your account',
  'staff.person.roles': 'What they can do, and where.',
  'staff.person.own': 'What you can do, and where. Somebody else has to change it.',
  'staff.noStore':
    'No store access yet',
  'staff.noStore.help':
    'They have an account here but cannot enter any store. Give them access, or remove them.',
  'staff.wholeOrganization':
    'Whole organization',
  'staff.inStore':
    '{store}: {role}',
  'staff.give':
    'Give access',
  'staff.change':
    'Change access',
  'staff.removeStore':
    'Remove from store',
  'staff.removeStore.label':
    'Remove {name} from {store}',
  'staff.removeStore.title':
    'Remove {name} from {store}?',
  'staff.removeStore.body':
    'They lose access to this store at once, and are signed out of it. Their other stores are not affected.',
  'staff.removeStore.done':
    '{name} can no longer enter {store}.',
  'staff.remove.title':
    'Remove {name}?',
  'staff.remove.body':
    'They lose access to every store of this organization at once, and are signed out everywhere. What they wrote stays.',
  'staff.withdrawn':
    'The invitation to {email} was withdrawn. Its link no longer works.',
  'staff.access.title':
    'Access for {name}',
  'staff.access.save':
    'Save access',
  'staff.access.saved':
    'Access for {name} was saved.',
  'staff.access.savedLost':
    'Access for {name} was saved. They can no longer enter {stores}.',
  'staff.access.replaces':
    'The role you choose applies in every store you tick.',
  'staff.access.replacesOrganization':
    'This person can work in the whole organization today. What you choose here replaces that: they lose every store you leave out.',
  'staff.access.chooseRole':
    'Choose a role',
  'staff.access.organizationRole':
    '{role} (whole organization)',
  'staff.access.organization.title':
    'This role covers the whole organization',
  'staff.access.organization.body':
    'It works in every store, including stores opened later, and reaches the organization\'s own settings.',
  'staff.access.organization.confirm':
    'Give access to the whole organization',
  'staff.access.stores':
    'Stores they can enter',
  'staff.access.stores.help':
    'They can enter only the stores you tick. A store opened later is not included.',
  'staff.access.stores.change':
    'They lose every store you untick, unless you choose to keep what they have there. A store opened later is not included.',
  'staff.access.now':
    'Now: {roles}',
  'staff.access.loses':
    'They lose this store when you save.',
  'staff.access.keep':
    'Keep what they have in {store}: {roles}',
  'staff.access.none':
    'No store is ticked, so there is nothing to save. To take every store away, remove this person.',
  'staff.access.noneButKept':
    'No store is ticked for the role you chose. To take away only these stores, remove them one by one.',
  'staff.access.allStores':
    'Select every store',
  'staff.role.blog-author':
    'Blog author',
  'staff.role.blog-author.help':
    'Writes and edits drafts of pages and posts, and adds images. Cannot publish, change anything already on the site, or decide on comments.',
  'staff.role.content-editor':
    'Content editor',
  'staff.role.content-editor.help':
    'Everything a blog author can do, and publishes, edits what is on the site, including menus, blogs and policies, and decides on comments.',
  'staff.role.store-administrator':
    'Store administrator',
  'staff.role.store-administrator.help':
    'Runs the chosen stores: content, design, settings, apps and their people. Has no say over the organization, its other stores or its billing.',
  'staff.error.lastOwner':
    'That person is the only owner of the organization. Make somebody else an owner first.',
  'staff.error.lastAdministrator':
    'That person is the only administrator of a store, so their access to it cannot be taken away.',
  'staff.error.notManager':
    'You do not manage the staff here.',
  'staff.error.role':
    'Choose what this person will be able to do.',
  'staff.error.reachesOrganization':
    'The role {role} reaches the whole organization. Confirm that, or choose another role.',
  'staff.error.stores':
    'Choose at least one store.',
  'staff.error.organizationNotYours':
    'Only somebody who manages the whole organization can give that access.',
  'staff.error.changedMeanwhile':
    'Somebody else changed this person’s access while you were here. Nothing was saved. Close this and look at it again.',
  'staff.error.storeNotYours':
    'You can only change access to stores whose staff you manage.',
  'staff.error.roleAboveYou':
    'The role {role} can do more than you can, so you cannot give it.',
  'staff.error.personAboveYou':
    'That person can do more than you can, so you cannot change their access.',
  'staff.error.self':
    'You cannot change your own access. Ask another administrator to do it.',
  'staff.error.notHere':
    'That person does not work here any more. Reload the page.',
  'staff.error.holdsOrganization':
    'That person\'s role covers the whole organization. Use Change access to choose their stores.',
  'staff.error.email':
    'Enter the email address to invite.',
  'staff.error.alreadyHere':
    'That person already works here. Change their access in the list instead.',
  'staff.error.alreadyInvited':
    'That person has already been invited. Withdraw the invitation first to send a new one.',
  'staff.error.notSent':
    'The invitation could not be emailed, so nobody was invited. Check the address and try again.',
  'staff.error.notWaiting':
    'That invitation is no longer waiting for an answer. Reload the page.',
  'organization.roles.error.heldInStores':
    'People hold this role in particular stores, so it cannot reach the whole organization. Create another role for that.',
  'invitation.opens.stores':
    'You will be able to enter {stores} as: {role}.',
  'invitation.opens.organization':
    'You will be able to enter every store of this organization as: {role}.',
  'account.title':
    'Your account',
  'account.name.title':
    'Your name',
  'account.name.help':
    'Shown to readers as the author of what you publish. Your email address is never shown.',
  'account.name.save':
    'Save name',
  'account.name.saved':
    'Your name was saved.',
  'account.language':
    'Language',
  'account.language.help':
    'The language of the admin, for you only. It applies at once.',
  'account.language.saved':
    'Your language was saved.',
  'account.error.firstName':
    'Enter your first name.',
  'account.error.nameTooLong':
    'Use {max} characters or fewer.',
  'account.error.nameIsEmail':
    'Readers see this name, so it cannot be an email address.',
  'account.error.locale':
    'Choose one of the languages in the list.',
  'blogPost.author.email':
    'Readers see the author, so it cannot be an email address.',
  'cms.author.addYourName':
    'Add your name',
  'cms.author.addYourName.why':
    'Add your name. Until then, readers see the store\'s name as the author.',
  'cms.author.unnamed':
    'Colleague without a name',

  // Store settings shell
  'storeSettings.notifications': 'Notifications',
  'storeSettings.resetInherited': 'Reset to inherited',
  'storeSettings.saveFailed': 'Could not save',

  // Webhooks — the merchant's side of an integration. The strings that matter
  // are the ones about SILENCE: a subscription to an event nothing emits, and
  // a signing secret shown once, both fail quietly on the far side.
  'notifications.email.title': 'Emails to you',
  'notifications.messages': 'Contact messages',
  'notifications.messages.to': 'Every message from your contact form is emailed to {email}.',
  'notifications.messages.owner':
    'Every message from your contact form is emailed to the store’s owner, because the store has no contact email of its own.',
  'notifications.messages.unread':
    'Every message from your contact form is emailed to the store’s contact email.',
  'notifications.messages.help':
    'If many arrive within an hour, one email sums up the rest. All of them are in Messages.',
  'notifications.messages.change': 'Change the contact email',
  'notifications.developers': 'For developers',
  'notifications.developers.help':
    'Send what happens in this store to another system. You need this only if somebody builds an integration for you.',
  'webhooks.event.auth.user.created': 'Account created',
  'webhooks.event.auth.tenant.created': 'Store created',
  'webhooks.event.auth.membership.granted': 'Somebody was given access',
  'webhooks.event.auth.membership.revoked': 'Somebody lost access',
  'webhooks.event.auth.partner.created': 'Partner created',
  'webhooks.event.auth.partner-access.requested': 'Partner asked for access',
  'webhooks.event.auth.partner-access.granted': 'Partner access granted',
  'webhooks.event.auth.partner-access.revoked': 'Partner access removed',
  'webhooks.event.auth.store.transferred': 'Store transferred',
  'webhooks.event.content.page.published': 'Page published',
  'webhooks.event.content.page.unpublished': 'Page hidden',
  'webhooks.event.content.page.updated': 'Page updated',
  'webhooks.event.content.page.deleted': 'Page deleted',
  'webhooks.event.content.blog.created': 'Blog created',
  'webhooks.event.content.blog.updated': 'Blog updated',
  'webhooks.event.content.blog.deleted': 'Blog deleted',
  'webhooks.event.content.blog_post.created': 'Post created',
  'webhooks.event.content.blog_post.updated': 'Post updated',
  'webhooks.event.content.blog_post.published': 'Post published',
  'webhooks.event.content.blog_post.unpublished': 'Post hidden',
  'webhooks.event.content.blog_post.deleted': 'Post deleted',
  'webhooks.event.content.comment.submitted': 'Comment written',
  'webhooks.event.content.comment.published': 'Comment published',
  'webhooks.event.content.comment.hidden': 'Comment hidden',
  'webhooks.event.content.definition.created': 'Content type created',
  'webhooks.event.storefront.theme.published': 'Theme published',
  'webhooks.event.storefront.preferences.updated': 'Site preferences updated',
  'webhooks.event.storefront.access.changed': 'Site access changed',
  'webhooks.event.storefront.redirect.created': 'Redirect created',
  'webhooks.event.files.file.uploaded': 'File uploaded',
  'webhooks.event.files.file.replaced': 'File replaced',
  'webhooks.event.files.file.deleted': 'File deleted',
  'webhooks.event.apps.app.installed': 'App installed',
  'webhooks.event.apps.app.uninstalled': 'App uninstalled',
  'webhooks.event.apps.app.suspended': 'App suspended',
  'webhooks.event.apps.app.unsuspended': 'App active again',
  'webhooks.event.apps.scopes.updated': 'App permissions changed',
  'webhooks.title': 'Webhook endpoints',
  'webhooks.subtitle.lead': 'We send a signed POST when one of these events happens. Delivery is at-least-once, so the same event can arrive twice — each request carries a stable',
  'webhooks.subtitle.tail': 'so your side can ignore one it has already handled.',
  'webhooks.failed.title': 'Could not complete that',
  'webhooks.failed': 'The request failed',
  'webhooks.secret.title': 'Copy this signing secret now',
  'webhooks.secret.lead': 'This is the only time it will be shown. Use it to verify the',
  'webhooks.secret.tail': 'header on every request we send. If it is lost, remove the endpoint and register it again.',
  'webhooks.empty': 'No endpoints yet. Nothing is being sent anywhere.',
  'webhooks.singular': 'endpoint',
  'webhooks.plural': 'endpoints',
  'webhooks.column.event': 'Event',
  'webhooks.column.endpoint': 'Endpoint',
  'webhooks.column.status': 'Status',
  'webhooks.remove': 'Remove',
  'webhooks.add.title': 'Add an endpoint',
  'webhooks.add.action': 'Add endpoint',
  'webhooks.field.event': 'Event',
  'webhooks.field.event.help': 'Requests carry it as {code}.',
  'webhooks.field.url': 'Endpoint URL',
  'webhooks.field.url.placeholder': 'https://example.com/webhooks/deservefirst',
  'webhooks.field.url.help': 'Must be https and reachable from the internet.',
  'webhooks.error.notAUrl': 'Enter a full web address, starting with https://.',
  'webhooks.error.notHttps': 'Use an address that starts with https://.',
  'webhooks.error.deliveryGone': 'This delivery is no longer in the list. Reload the page.',
  'webhooks.error.gone': 'This webhook is no longer in the list. Reload the page.',
  'webhooks.error.internalAddress':
    'This address is on this server or a private network. Use one that can be reached from the internet.',
  'auth.reset.sent': 'If that address has an account, a reset link is on its way.',
  'banner.email.why': 'Confirm {email}, so that we know this account is yours if you ever lose your password.',
  'mail.error.disabled': 'Email is turned off on this platform, so nothing was sent.',
  'mail.error.tooMany':
    'Several emails were already sent to this address. Look in its inbox and spam folder, or try again in {minutes} min.',
  'webhooks.deliveries.title': 'Recent deliveries',
  'webhooks.deliveries.empty': 'Nothing has been sent yet.',
  'webhooks.deliveries.singular': 'delivery',
  'webhooks.deliveries.plural': 'deliveries',
  'webhooks.deliveries.column.attempts': 'Attempts',
  'webhooks.deliveries.column.response': 'Response',
  'webhooks.deliveries.notAttempted': 'Not attempted yet',
  'webhooks.deliveries.replay': 'Send again',

  // Domains — a store's own hostname, and the two DNS answers that decide
  // whether it works. Ownership and Traffic are separate on purpose: one can
  // be right while the other is not, and a single "verified" hides that.
  'domains.title': 'Connect existing domain',
  'domains.subtitle':
    'Enter a domain you already own. You will be given a DNS record to add at your registrar, which is how we confirm it is yours before serving anything on it.',
  'domains.verified': 'Verified',
  'domains.waiting': 'Waiting for DNS',
  'domains.records.lead':
    'Add these at your registrar. The first proves the domain is yours; the second is what sends visitors to your store.',
  'domains.record.suffix': '{label} · {type} record',
  'domains.connect': 'Connect domain',
  'domains.target.title': 'Domain target and type',
  'domains.target': 'Target',
  'domains.type': 'Type',
  'domains.type.primary': 'Primary domain',
  'domains.type.other': 'Leads to the primary domain',
  'domains.type.alone': 'Opens your store',
  'domains.primary': 'Primary',
  'domains.check': 'Check DNS',
  'domains.makePrimary': 'Make primary',
  'domains.disconnect': 'Disconnect',
  'domains.field.domain': 'Domain',
  'domains.field.domain.placeholder': 'shop.example.com',
  'domains.ownership': 'Ownership',
  'domains.traffic': 'Traffic',
  'domains.record.name': 'Name',
  'domains.record.value': 'Value',

  // Locations — where stock lives and what may ship from it. The two badges
  // are the point of the screen: a location holding inventory that fulfils
  // nothing is a warehouse, and a merchant who cannot tell which is which
  // cannot explain why an order could not be filled.
  'locations.title': 'Locations',
  'locations.subtitle':
    'Stock is counted per location, and only locations that fulfil orders can be picked from at checkout.',
  'locations.failed': 'That did not work',
  'locations.empty': 'No locations yet. Stock has nowhere to live until there is one.',
  'locations.badge.archived': 'Archived',
  'locations.badge.fulfils': 'Fulfils orders',
  'locations.badge.stockOnly': 'Stock only',
  'locations.noAddress': 'No address',
  'locations.edit': 'Edit',
  'locations.close': 'Close',
  'locations.archive': 'Archive',
  'locations.restore': 'Restore',
  'locations.save': 'Save',
  'locations.field.name': 'Name',
  'locations.field.address': 'Address',
  'locations.field.country': 'Country',
  'locations.field.fulfils': 'Fulfils orders',
  'locations.field.fulfils.help':
    'Turn this off for a location that holds stock but never ships it.',
  // Counted with two keys rather than one interpolated string: `interpolate`
  // fills placeholders and does not pluralise, and a language that needs a
  // different word for one is not served by appending an "s".
  'locations.count.one': '1 active location.',
  'locations.count.many': '{count} active locations.',
  'locations.add.title': 'Add a location',
  'locations.add.action': 'Add location',
  'locations.add.cancel': 'Cancel',
  'locations.readOnly': 'Your seat can see locations but not change them.',

  // Commerce settings — the two screens that decide whether a checkout can
  // complete at all. Both empty states say what the CONSEQUENCE is rather than
  // just that a list is empty, because "no rates configured" reads as tidy and
  // means nobody can buy anything.
  'commerce.shipping.title': 'Shipping rates',
  'commerce.shipping.subtitle':
    'What a customer is quoted at checkout. A rate that is off is not offered.',
  'commerce.shipping.unreadable.title': 'Could not load rates',
  'commerce.shipping.unreadable.body':
    'Delivery may be turned off for this store, or the API did not answer. This is not the same as having no rates — nothing has been changed.',
  'commerce.shipping.none.title': 'No rates configured',
  'commerce.shipping.none.body':
    'Checkout cannot quote delivery, so nobody can complete an order. Rates are added through the API until this screen can create them.',
  'commerce.shipping.offer': 'Offer {name} at checkout',
  'commerce.shipping.failed': 'Could not change that rate',
  'commerce.payments.title': 'Payment methods',
  'commerce.payments.subtitle':
    'How a customer pays. These are the ones this store takes itself — a provider an app installs is managed through that app.',
  'commerce.payments.unreadable.title': 'Could not load payment methods',
  'commerce.payments.unreadable.body':
    'Payments may be turned off for this store, or the API did not answer. This is not the same as having none — nothing has been changed.',
  'commerce.payments.none.title': 'No payment methods',
  'commerce.payments.none.body':
    'Checkout has nothing to offer, so nobody can complete an order.',
  'commerce.payments.needsApproval': 'Needs approval',
  'commerce.payments.offer': 'Offer {name} at checkout',
  'commerce.payments.failed': 'Could not change that method',

  // Gift cards — a balance the shop was already paid for. The screen says what
  // it can and cannot do, and both halves have to stay true: this copy went on
  // claiming the checkout could not spend a card for a whole batch after it
  // could (B36-008), which is worse than saying nothing.
  'giftCards.title': 'Gift cards',
  'giftCards.subtitle': 'Balances your shop has already been paid for',
  'giftCards.failed': 'That did not work',
  'giftCards.how.title': 'How this works today',
  'giftCards.how.body':
    'You can issue cards and keep their balances here, and a card’s code is shown once when you create it. A shopper can spend a card at checkout: it pays what it can towards the order and the balance here goes down by that much. The order still records its full total, because a gift card is a payment rather than a discount. Nothing on this page is an estimate.',
  // Named apart from the body so the absence is a statement rather than a
  // silence — a merchant looking for a redemption history should be told it is
  // not here, not left to conclude the feature is broken (R5).
  'giftCards.how.notYet':
    'There is no redemption history or outstanding-balance total yet. Each card shows what is left of what it was issued for.',
  'giftCards.list.title': 'Cards',
  'giftCards.list.empty': 'No gift cards yet.',
  'giftCards.status.active': 'Active',
  'giftCards.status.disabled': 'Turned off',
  'giftCards.status.used': 'Used up',
  'giftCards.balanceOf': '{balance} left of {initial}',
  'giftCards.expiresOn': 'Expires {date}',
  'giftCards.issued.title': 'Card created — copy the code now',
  'giftCards.issued.once':
    'This is the only time this code can be shown. It is stored hashed, so nobody — including this platform — can look it up again. If it is lost, issue another card.',
  'giftCards.issue.title': 'Issue a card',
  'giftCards.issue.action': 'Issue card',
  'giftCards.issue.note':
    'The code is generated here rather than chosen, because a card is spendable by whoever holds it.',
  'giftCards.field.amount': 'Amount ({currency})',
  'giftCards.field.amount.help': 'What the card is worth. The shop has already been paid this.',
  'giftCards.field.expiresAt': 'Expires',
  'giftCards.field.optional': 'Optional',
  'giftCards.field.note': 'Note',
  'giftCards.field.note.help': 'For your own records — who it was for, or which order paid for it.',
  'giftCards.field.balance': 'Balance',
  'giftCards.balance.save': 'Save balance',
  'giftCards.disable': 'Turn off',
  'giftCards.enable': 'Turn on',
  'giftCards.column.code': 'Code',
  'giftCards.column.balance': 'Balance',
  'giftCards.column.status': 'Status',
  'giftCards.column.expires': 'Expires',

  // Settings — General and Policies. The two subtrees a merchant opens most.
  'settings.general.saveFailed': 'That did not save',
  'settings.general.addressSaveFailed': 'That address did not save.',
  'settings.general.contact': 'Store contact details',
  'settings.general.noEmail': 'No email',
  'settings.general.noPhone': 'No phone number',
  'settings.general.name': 'Store name',
  'settings.general.name.help':
    'Shown to staff in the admin and to customers wherever the store is named.',
  'settings.general.email': 'Store contact email',
  'settings.general.email.help':
    'Where customers reach you. Leave blank if you would rather not publish one.',
  'settings.general.phone': 'Store phone',
  'settings.general.defaults': 'Store defaults',
  'settings.general.timezone': 'Time zone',
  'settings.general.timezone.help': 'The clock behind every date in your store, such as when a post goes live.',
  'settings.general.timezone.search': 'Find a time zone',
  'settings.general.timezone.search.example': 'Paris, Tokyo, Pacific…',
  'settings.general.timezone.search.none': 'No time zone matches “{search}”.',
  'settings.general.timezone.search.more': 'Showing {shown} of {total}. Type more to narrow it down.',
  'settings.general.language': 'Default language',
  'settings.general.currency': 'Store currency',
  'settings.general.currency.help':
    'Prices are stored in this currency. Changing it does not convert existing prices.',
  'settings.general.address': 'Store address',
  'settings.general.address.help':
    'Used on invoices and receipts, and by tax and shipping rules that ask where you trade from.',
  'settings.general.address.line1': 'Address',
  'settings.general.address.line2': 'Apartment, suite, etc.',
  'settings.general.address.city': 'City',
  'settings.general.address.region': 'State or region',
  'settings.general.address.postalCode': 'Postal code',
  'settings.general.address.country': 'Country',
  'settings.general.address.country.help': 'Needed once any other part of the address is filled in.',
  'settings.general.notSet': 'Not set',
  'settings.general.save': 'Save',

  'settings.policies.title': 'Written policies',
  'settings.policies.help':
    'Your theme can link to these, for example from the footer. A policy you have not written is left out rather than linked to an empty page.',
  'settings.policies.saveFailed': 'That did not save',
  'settings.policies.kept': 'Unsaved text',
  'settings.policies.published': 'On your storefront',
  'settings.policies.unwritten': 'Not written',
  'settings.policies.bodyLabel': '{policy} text',
  'settings.policies.body.help':
    'Emptying this removes the policy from your site.',

  // The two residuals the analyst named.

  // Partner — Payouts. A shell, and the copy is the product: no money moves
  // in this install, so the screen says so rather than offering a button.
  'payouts.title': 'Payouts',
  'payouts.subtitle': 'Earnings from referrals, and how they are paid out',
  'payouts.empty.title': 'No payouts yet',
  'payouts.empty.body':
    'Payouts appear here when referral earnings are recorded. Nothing has been earned by this organization, so there is nothing owed.',
  'payouts.method.title': 'Payout method',
  'payouts.method.body':
    'Not configured. This install has no settlement provider, so there is no account for money to arrive in and no schedule to show you.',
  'payouts.method.who':
    'Adding one is an administrator’s job, not something this page can do on your behalf — which is why it does not offer to.',

  // Partner — Team.
  'team.title': 'Users',
  'team.failed': 'Could not complete that',
  'team.column.person': 'Person',
  'team.column.role': 'Role',
  'team.column.reach': 'Can reach',
  'team.invited': 'Invited',
  'team.role.owner': 'Owner',
  'team.role.admin': 'Admin',
  'team.role.member': 'Member',
  'team.role.owner.means': 'Everything, including who works here',
  'team.role.admin.means': 'Client work, and creating stores',
  'team.role.member.means': 'Read-only in every client store',
  'team.owner.transfer': 'Transfer ownership to change',
  'team.remove': 'Remove',
  'team.remove.title': 'Remove {name} from this team?',
  'team.remove.body':
    'They lose this partner organization and every store that belongs to it, at once.',
  'team.remove.cancel': 'Cancel',
  'team.add.title': 'Add someone',
  'team.field.role': 'Role',
  'team.add.help': 'Adding people to a partner account is not available yet.',
  // `EntityList` rendered a boolean column as `Yes` / `No` in every locale.
  'common.yes': 'Yes',
  'common.no': 'No',

  /**
   * Status and kind vocabularies read straight off a DTO (**B82-019**).
   *
   * The French products list printed `active` / `draft` / `archived` in its
   * status column while the filter chips beside them read **Actif** /
   * **Brouillon** / **Archivé** — the same words, one set translated, one set
   * not, a few pixels apart. Half a screen translated is worse than none: the
   * chips teach a reader those words exist and the column then contradicts
   * them.
   *
   * The register said the catalogue side was already done because
   * `products.status.*` existed. Sweeping the shape instead of the two named
   * instances found **26 places** rendering a platform enum raw, across
   * **fifteen** vocabularies, of which **four** had complete keys. The
   * catalogue side was a sixth done.
   *
   * Every vocabulary below is PLATFORM-defined — a closed set the platform
   * writes and may therefore translate. A merchant's own product type, vendor
   * name, or metaobject type handle is NOT here and must never be
   * (**B67-003**): the handle a merchant typed has to read identically in
   * every locale or they cannot match the badge to what they named.
   *
   * Keys are camelCase wherever the wire value is hyphenated or underscored
   * (`on-hold` → `onHold`, `client_transfer` → `clientTransfer`). `KEY_SHAPED`
   * admits neither character, so a literal `companies.status.on-hold` would
   * read as prose to every rule in `navigation-labels` and be reported as an
   * English sentence sitting in a component.
   */
  'catalogs.status.draft': 'Draft',
  'catalogs.status.published': 'Published',
  'catalogs.status.archived': 'Archived',

  'companies.status.active': 'Active',
  'companies.status.onHold': 'On hold',
  'companies.status.closed': 'Closed',

  'metaobject.status.scheduled': 'Scheduled',
  'metaobject.status.draft': 'Draft',
  'metaobject.status.published': 'Active',
  'metaobject.status.title': 'Status',
  'metaobject.status.reach.pages': 'An active entry has a public page that everyone can open.',
  'metaobject.status.reach.themes': 'An active entry can be shown to visitors by your theme.',
  'metaobject.status.reach.private': 'This content type is not shown on the online store, so visitors do not see its entries.',
  'metaobject.schedule.from': 'Active from {date}',

  'collections.type.manual': 'Manual',
  'collections.type.automated': 'Automated',

  /**
   * How a collection orders its products — a SECOND enum on the same list, and
   * the one that proved the fix (**B82-019**).
   *
   * `sortOrder` and `type` share the value `manual`, so after the type column
   * was keyed the sorting column beside it still said `manual` on a French
   * seat — in the next cell along, from the same row. Two vocabularies, two
   * namespaces: a single shared `status.*` family could not have told them
   * apart, and the French words are not even the same part of speech.
   */
  'collections.sortOrder.manual': 'Manual',
  'collections.sortOrder.bestSelling': 'Best selling',
  'collections.sortOrder.titleAsc': 'Title A–Z',
  'collections.sortOrder.titleDesc': 'Title Z–A',
  'collections.sortOrder.priceAsc': 'Price, low to high',
  'collections.sortOrder.priceDesc': 'Price, high to low',
  'collections.sortOrder.createdDesc': 'Newest first',

  // Two vocabularies on one screen: an endpoint is subscribed or not, and each
  // delivery to it either arrived or did not. They are not the same words and
  // sharing a namespace would let them drift into each other.
  'webhooks.status.active': 'Active',
  'webhooks.status.paused': 'Paused',
  'webhooks.status.disabled': 'Turned off',
  'webhooks.deliveries.status.pending': 'Pending',
  'webhooks.deliveries.status.delivered': 'Delivered',
  'webhooks.deliveries.status.failed': 'Failed',
  'webhooks.deliveries.status.dead': 'Given up',

  'charges.status.pending': 'Pending',
  'charges.status.active': 'Active',
  'charges.status.declined': 'Declined',
  'charges.status.cancelled': 'Cancelled',
  'charges.status.expired': 'Expired',

  'apps.status.draft': 'Draft',
  'apps.status.published': 'Published',
  'apps.status.suspended': 'Suspended',

  'functions.status.active': 'Active',
  'functions.status.disabled': 'Turned off',

  'scopeReview.decision.approved': 'Approved',
  'scopeReview.decision.denied': 'Denied',
  // The fallback beside the two decisions — an unkeyed `<Badge>Waiting</Badge>`
  // the enum sweep found sitting next to them.
  'scopeReview.decision.waiting': 'Waiting',

  /**
   * Purchase orders and transfers share one screen and one vocabulary, so this
   * is the union of both unions. `inTransit` replaces a `.replace('-', ' ')`
   * the component ran on the wire value to make `in-transit` read as English —
   * a de-hyphenation that is nonsense in any other language.
   */
  'receiving.status.draft': 'Draft',
  'receiving.status.ordered': 'Ordered',
  'receiving.status.partial': 'Partly received',
  'receiving.status.received': 'Received',
  'receiving.status.cancelled': 'Cancelled',
  'receiving.status.inTransit': 'In transit',

  'stores.type.live': 'Live',
  'stores.type.development': 'Development',
  'stores.type.clientTransfer': 'Client transfer',
  'stores.type.passwordProtected': 'Password protected',
  'stores.status.active': 'Active',
  'stores.status.paused': 'Paused',
  'stores.status.closed': 'Closed',

  /**
   * A seat, named by the ACCESS rather than by the person holding it.
   *
   * `team.invited` already says `Invitée` in French, which assigns a gender to
   * whoever was invited. The subject here is a person, so these name what is
   * true of their access — sent, active, withdrawn — and agree with nothing
   * about them.
   */
  'members.status.active': 'Active',
  'members.status.pending': 'Invited',
  'members.status.revoked': 'Revoked',

  /**
   * The words a LIST ROUTE declares (**B82-029**).
   *
   * Column headers, facet options and built-in saved-view names, which were
   * English literals in twelve route files. Nothing renders them differently
   * than before: `EntityList` has run `t()` over `column.label`,
   * `filter.label`, every option label and `createLabel` since it was written,
   * and `ListScreen` has run it over `view.name` — so this migration is the
   * route's strings becoming keys and no renderer changing at all.
   *
   * Which is also why the gap outlived three packs of badge work. **B82-019**
   * fixed the status CELL on these screens and the header above it stayed
   * `Status`, because the cell is drawn by a component and the header is
   * declared by the route, and only one of those two had ever been swept.
   *
   * REUSE is the arithmetic here, not addition. A purchase-order filter
   * offering `Draft` / `Ordered` / `Partly received` asks for exactly the words
   * `receiving.status.*` already holds for the badge one column over, so it
   * resolves the SAME key — the thing the `customers.consent.notSubscribed`
   * comment above celebrates, applied to nine more lists. Of the 112 literals
   * this closed, 24 needed no key at all.
   */
  'requests.singular': 'request',
  'requests.plural': 'requests',
  'requests.column.reference': 'Request',
  'requests.column.status': 'Status',
  'requests.column.items': 'Items',
  'requests.column.subtotal': 'Subtotal',
  'requests.filters.status': 'Status',
  'requests.views.all': 'All',
  'requests.views.toQuote': 'To quote',
  'requests.views.awaitingReply': 'Awaiting reply',

  /**
   * The request statuses as a BADGE reads them (**B82-032**).
   *
   * Two vocabularies for seven values, and the split is grammatical rather than
   * duplication. `request.status.*` — singular, the orders module's refusal
   * vocabulary — holds lowercase sentence fragments on purpose: they are
   * interpolated into « Une demande {status} ne peut pas être modifiée. » and
   * a capital inside that sentence is wrong. `requests.status.*` — plural, the
   * list screen's vocabulary, named like every other list's
   * (`products.status`, `messages.status`, `companies.status`) — is what a
   * badge and a filter chip show on their own, where Title Case is what every
   * other badge in the admin uses.
   *
   * Before this split the requests list was the only screen in the product
   * whose badge read « refusée » in lower case, because it was borrowing the
   * fragment. Lower-casing the Title Case word at the interpolation site was
   * the alternative and was rejected: first-letter case is positional in
   * French and English and is not in every language, so that fix would be a
   * cosmetic that cannot survive a third locale — the same objection that
   * retired the `in-transit` → `in transit` de-hyphenation.
   *
   * The two cannot drift: a rule asserts, in BOTH catalogues, that each badge
   * word is its fragment with the first letter raised.
   */
  'requests.status.draft': 'Draft',
  'requests.status.submitted': 'Submitted',
  'requests.status.quoted': 'Quoted',
  'requests.status.accepted': 'Accepted',
  'requests.status.declined': 'Declined',
  'requests.status.expired': 'Expired',
  'requests.status.cancelled': 'Cancelled',

  'purchaseOrders.singular': 'purchase order',
  'purchaseOrders.plural': 'purchase orders',
  'purchaseOrders.column.reference': 'Purchase order',
  'purchaseOrders.column.supplier': 'Supplier',
  'purchaseOrders.column.status': 'Status',
  'purchaseOrders.column.expected': 'Expected',
  'purchaseOrders.column.destination': 'Destination',
  'purchaseOrders.column.items': 'Items',
  'purchaseOrders.filters.status': 'Status',
  'purchaseOrders.views.all': 'All',
  'purchaseOrders.views.open': 'Open',
  // The value under `Expected` when nobody set a date. A value, not a label,
  // and it was the one English word in that summary a column sweep walks past.
  'purchaseOrders.expectedNotSet': 'Not set',

  'transfers.singular': 'transfer',
  'transfers.plural': 'transfers',
  'transfers.column.reference': 'Transfer',
  'transfers.column.status': 'Status',
  'transfers.column.items': 'Items',
  'transfers.column.origin': 'From',
  'transfers.column.destination': 'To',
  'transfers.filters.status': 'Status',
  'transfers.views.all': 'All',

  'collections.singular': 'collection',
  'collections.plural': 'collections',
  'collections.column.title': 'Title',
  'collections.column.type': 'Type',
  'collections.column.sortOrder': 'Product sorting',
  'collections.filters.type': 'Collection type',
  'collections.views.all': 'All',

  'companies.singular': 'company',
  'companies.plural': 'companies',
  'companies.column.name': 'Company',
  'companies.column.status': 'Status',
  'companies.column.locations': 'Locations',
  'companies.column.contacts': 'Contacts',
  'companies.filters.status': 'Account status',
  'companies.views.all': 'All',

  'segments.singular': 'segment',
  'segments.plural': 'segments',
  'segments.column.name': 'Segment',
  'segments.column.match': 'Matches',
  'segments.filters.match': 'Condition match',
  'segments.match.all': 'All conditions',
  'segments.match.any': 'Any condition',
  'segments.views.all': 'All',

  'articles.column.title': 'Title',
  'articles.column.published': 'Published',
  'articles.views.all': 'All',
  // `Drafts` the tab, not `Draft` the status — a tab names a set, which is why
  // this is not `articles.status.draft` (`pages.views.draft` says the same).
  'articles.views.draft': 'Drafts',

  'metaobjects.singular': 'content type',
  'metaobjects.plural': 'content types',
  'metaobjects.column.name': 'Name',
  'metaobjects.column.type': 'Type',
  'metaobjects.column.description': 'Description',
  'metaobjects.views.all': 'All',

  'menus.singular': 'menu',
  'menus.plural': 'menus',
  'menus.column.title': 'Title',
  'menus.column.handle': 'Handle',
  'menus.views.all': 'All',

  'messages.views.all': 'All',

  /**
   * The two dashboards that are not Home.
   *
   * Both passed their subtitle through `Dashboard`'s `storeName` — a prop that
   * carries the merchant's own store name on Home and was carrying platform
   * copy here, which is how a sweep for copy-shaped ATTRIBUTE NAMES missed it
   * (**B82-028**): nothing called `storeName` looks like chrome.
   *
   * The headings themselves are `nav.store.analytics` / `nav.store.growth`,
   * which already said the word in both languages and were wired to the rail
   * only. Two subtitles are all this needed.
   */
  'page.analytics.sub': 'What has happened',
  'page.growth.sub': 'What needs attention',

  // The note under every sign-in card (**B82-028**).
  'auth.needHelp.store': 'Need help? Contact your store owner or administrator.',
  'auth.needHelp.inviter': 'Need help? Contact whoever invited you.',
  // Both halves of the row `PartnerStart` writes there, which was JSX text
  // inside the same attribute and so invisible to a literal sweep.
  'auth.signedIn': 'Signed in already.',
  'auth.logOut': 'Log out',
  /**
   * The rest of `PartnerStart`, keyed with its note rather than after it.
   *
   * Three of these are JSX text, which is **B81-005**'s layer and not this
   * pack's — they are here because the screen has five strings and keying only
   * the one in the attribute would make it LOOK migrated while four fifths of
   * it stayed English. Half a screen is worse than either half.
   */
  'partnerStart.create': 'Create and set up a new partner organization',
  'partnerStart.join': 'Join an existing partner organization',
  'partnerStart.join.help':
    'Joining is by invitation — ask an admin of that organization to send you one.',
  /**
   * The two SERVER pages a mail client sends people to (**B82-028** /
   * **B82-014**).
   *
   * `verify-email` and `invitation` are routes, not components, so no hook
   * reaches them — the same obstacle **B82-014** solved for `/account/security`
   * with a client component between the route and the heading, and the same
   * solution here. The route keeps the token work; the screen owns the words.
   */
  'auth.emailConfirmed.done': 'Nothing else to do. You can close this tab.',
  'auth.emailConfirmed.resend': 'Sign in and we will send another from your account settings.',
  'auth.invitation.oneUse':
    'Invitations expire, can be used only once, and can be withdrawn. Ask for a new one.',
  'auth.goToSignIn': 'Go to sign in',
  // The name an invitation carries when the preview could not read one. A
  // `{param}` must not carry platform-written English (**B58-005**), which is
  // exactly what this was doing inside « Rejoindre {name} ».
  'invitation.organization.unnamed': 'your organization',
  // The stand-in when an organisation has no name yet — a FALLBACK, which is
  // the shape **B73-004** named and this is its last instance under `app/`.
  'partners.organization.unnamed': 'This organization',
  // Same shape on the partner home: the heading names the organisation, and
  // this is what it says on the day the `/partners` read fails.
  'partners.overview.unnamed': 'Overview',

  /**
   * Remaining `label:` / `name:` declarations under `apps/web/components`
   * (**B82-038**). The three condition builders were keyed first because they
   * held the vocabularies; these are the rest of the filed shape.
   *
   * Reuse where the same word is already held for the same reason:
   * `products.status.*` for the product status select, `products.archive.action`
   * for Archive, `page.visibility.publish` for Publish, `nav.partner.*` for the
   * partner overview destinations, `nav.section.apps` / `page.scopeRequests` /
   * `page.apiExplorer` / `page.modules` for the operator rail.
   */
  'company.terms.dueOnReceipt': 'Due on receipt',
  'company.terms.net15': 'Net 15',
  'company.terms.net30': 'Net 30',
  'company.terms.net60': 'Net 60',
  'company.terms.prepaid': 'Prepaid',
  'company.role.ordering': 'Can order',
  'company.role.viewing': 'Can view only',
  'company.role.admin': 'Administrator',
  'menu.target.home': 'Home page',
  'menu.target.collection': 'Collection',
  'menu.target.product': 'Product',
  'menu.target.page': 'Page',
  'menu.target.blog': 'Blog',
  'menu.target.policy': 'Policy',
  'menu.target.search': 'Search',
  'menu.target.http': 'External link',
  'receiving.action.markOrdered': 'Mark as ordered',
  'receiving.action.markShipped': 'Mark as shipped',
  'app.health.calls': 'Calls',
  'app.health.yourErrors': 'Your errors',
  'app.health.ourErrors': 'Our errors',
  'app.health.deprecated': 'Deprecated',
  'app.logs.outcome.any': 'Any outcome',
  'app.logs.outcome.ok': 'Succeeded',
  'app.logs.outcome.clientError': 'App error (4xx)',
  'app.logs.outcome.serverError': 'Platform error (5xx)',
  'app.logs.types.all': 'All types ({count})',
  'catalogs.views.all': 'All',
  'catalogs.views.draft': 'Drafts',
  'catalogs.views.published': 'Published',
  'catalogs.views.archived': 'Archived',
  'partner.overview.built': 'Stores you built',
  'partner.overview.apps': 'Apps',
  'app.overview.versions': 'Versions',
  'app.overview.functions': 'Functions',
  'app.overview.apiHealth': 'API health',
  'app.overview.logs': 'Logs',
  'app.overview.webhooks': 'Webhooks',
  'partner.focus.buildStores': 'Build new {brand} stores for clients',
  'partner.focus.buildApps': 'Build apps',
  'partner.focus.buildThemes': 'Build themes',
  'partner.focus.services': 'Provide services for existing businesses',
  'partner.focus.other': 'Other',
  'theme.align.left': 'Left',
  'theme.align.center': 'Centre',
  'theme.align.right': 'Right',
  'themes.editor.chooseFrom': 'Choose from {count}…',
  'themes.editor.addBlock.placeholder': 'Add a block…',

  /**
   * Remaining `label=` / `hint:` / `title:` / `helpText=` under
   * `apps/web/components`. The four screens named with the pack — AppHealth,
   * CompanyDetail, MenuEditor, ProductDetail — are finished end to end, so
   * their headings, buttons and prose live here too.
   *
   * Reuse where the same word is already held for the same reason:
   * `menus.column.title` / `locations.field.name` / `locations.field.country` /
   * `team.field.role` / `products.column.status` / `products.column.product` /
   * `products.column.price` / `variants.title` / `inventory.column.sku` /
   * `pages.column.url` / `nav.store.companies` / `nav.store.menus` /
   * `nav.section.apps` / `nav.store.products` / `companies.column.locations` /
   * `companies.column.contacts` / `article.field.title` / `kit.save` /
   * `kit.discard` / `variants.remove` / `createOrg.country` /
   * `organization.invitations.email` / `files.filter.type`.
   */
  'app.health.hint.days': 'Last {days} days',
  'app.health.hint.yourErrors': '4xx — the app asked wrongly',
  'app.health.hint.ourErrors': '5xx — our fault',
  'app.health.hint.deprecated': 'Calls that will stop working',
  'app.health.beingRemoved': 'Being removed',
  'app.health.deprecation.one': '{name} — {count} call',
  'app.health.deprecation.many': '{name} — {count} calls',
  'app.health.slowest': 'Slowest endpoints',
  'app.health.slowest.detail': '{ms}ms average over {count}',
  'app.health.empty.title': 'No calls yet',
  'app.health.empty.body':
    'Requests appear here once a merchant installs this app and it starts working.',
  'app.health.column.when': 'When',
  'app.health.column.request': 'Request',
  'app.health.column.status': 'Status',
  'app.health.column.took': 'Took',
  'app.health.resource.one': 'call',
  'app.health.resource.many': 'calls',
  'app.overview.hint.versions': 'What this app has asked merchants to approve, and what they approved.',
  'app.overview.hint.functions': 'Code this app runs inside the platform’s own decisions.',
  'app.overview.hint.apiHealth': 'What this app called, and what came back.',
  'app.overview.hint.logs': 'Every call, filterable by type and outcome.',
  'app.overview.hint.webhooks': 'The topics this app asked for, and whether we reached it.',
  'partner.overview.hint.built':
    'You can work in them without asking anybody',
  'partner.overview.hint.apps': 'The apps this organization publishes.',
  'company.hold': 'Put on hold',
  'company.resume': 'Resume trading',
  'company.close': 'Close account',
  'company.onHold.body':
    'Nobody at this company can place an order while it is on hold. The relationship and its terms are kept — resuming picks up exactly where it left off.',
  'company.locations.help':
    'Terms belong to a location, not the company — sites of the same group genuinely differ.',
  'company.locations.save': 'Save locations',
  'company.locations.add': 'Add location',
  'company.locations.default': 'Default location',
  'company.locations.makeDefault': 'Make default',
  'company.contacts.save': 'Save contacts',
  'company.contacts.add': 'Add contact',
  'company.contacts.empty': 'Nobody can act for this company yet.',
  'company.field.person': 'Person',
  'company.field.paymentTerms': 'Payment terms',
  'company.contacts.open': 'Open {name}',
  'menu.field.menuTitle': 'Name',
  'menu.item.untitled': 'Untitled item',
  'menu.item.add': 'Add menu item',
  'menu.item.addSub': 'Add sub-item',
  'menu.item.addSub.named': 'Add sub-item to {title}',
  'menu.item.edit.named': 'Edit {title}',
  'menu.saved.body': 'Your storefront navigation is updated.',
  // Navigation: menu editor, module availability, mobile rail, search.
  'menu.target.article': 'Blog post',
  'menu.target.content_type': 'List of entries',
  'menu.target.entry': 'Entry',
  'menu.field.label': 'Label',
  'menu.field.link': 'Link',
  'menu.field.link.placeholder': 'Search or paste a link',
  'menu.field.link.help': 'Choose a page of your store, or type a web address, mailto: and an email, or # for a heading with no link.',
  'menu.pick.results': 'Matching links',
  'menu.pick.none': 'Nothing matches. Check the spelling, or type a full web address.',
  'menu.item.leadsTo': '{kind}: {title}',
  'menu.item.edit': 'Edit',
  'menu.item.edit.title': 'Edit menu item',
  'menu.item.apply': 'Apply changes',
  'menu.item.addAction': 'Add',
  'menu.item.remove.title': 'Remove “{title}”?',
  'menu.item.remove.body': 'The page it links to is not affected.',
  'menu.item.remove.nested': 'The items nested under it are removed too. The pages they link to are not affected.',
  'menu.move.handle': 'Move {title}',
  'menu.move.help': 'Drag an item by its handle, or focus the handle and use the arrow keys: up and down to reorder, right to nest, left to move out.',
  'menu.move.done': '{title} moved to position {position} of {total}, level {level}.',
  'menu.move.blocked': '{title} cannot move that way.',
  'menu.link.unpublished': 'Not published',
  'menu.link.deleted': 'Deleted',
  'menu.link.unavailable': 'Not available in this store',
  'menu.links.broken.title': 'Links that visitors cannot open: {count}',
  'menu.links.broken.body': 'These items are hidden on your storefront until you publish what they link to, or choose another link.',
  'menu.handle.edit': 'Themes find a menu by its handle. If you change it, choose the menu again in your theme.',
  'menu.delete': 'Delete menu',
  'menu.delete.title': 'Delete “{title}”?',
  'menu.delete.body': 'Any part of your theme that shows this menu will be empty. This cannot be undone.',
  'menu.cancel': 'Cancel',
  'menu.error.stale': 'Someone else changed this menu while you were editing it. Reload the page to see their version, then make your changes again.',
  'menu.error.itemInvalid': 'This menu could not be saved because {field} is missing or not valid.',
  'menu.error.targetMissing': '"{title}" links to something this store does not have. Choose another link.',
  'menu.error.handleProtected': '"{handle}" is a default menu, so its handle cannot change.',
  'menu.error.deleteProtected': '"{handle}" is a default menu and cannot be deleted.',
  'menu.error.handleTaken': 'Another menu already uses the handle "{handle}".',
  'nav.store.themes': 'Themes',
  'setup.title': 'Set up your store',
  'setup.progress': '{done} of {total} done.',
  'setup.addProduct.label': 'Add your first product',
  'setup.addProduct.description': 'A title and a price are enough to start — the rest can come later.',
  'setup.nameStore.label': 'Name your store',
  'setup.nameStore.description': 'People see this on your site and in your emails.',
  'setup.payments.label': 'Set up payments',
  'setup.payments.description': 'Choose how customers pay you before you open.',
  'setup.domain.label': 'Add a custom domain',
  'setup.domain.description': 'A branded address people can recognise and trust.',
  'chrome.backTo': 'Back to {name}',
  'setup.openStore.label': 'Open your store',
  'setup.openStore.description': 'It is private until you do. Then everyone can see what you have published.',
  'setup.writePage.label': 'Write an About page',
  'setup.writePage.description': 'The page people read to find out who you are.',
  'setup.writePost.label': 'Write your first blog post',
  'setup.writePost.description': 'Posts are what bring readers back to your site.',
  'access.notHere.title':
    'Not available for this store: {title}',
  'access.notHere.untitled': 'This page',
  'access.notHere.body': 'This feature is not turned on for this store. Your data is safe, and the page will work again if the feature is turned on.',
  'access.notHere.home': 'Go to Home',
  'access.off.title': '{title}: not available right now',
  'access.off.body': 'This feature is turned off on the platform. Your data is safe, and the page will work again if the feature is turned on.',
  'chrome.openMenu': 'Open menu',
  'chrome.closeMenu': 'Close menu',
  'search.none.title': 'No results for “{term}”',
  'search.none.body': 'Check the spelling, or try fewer words.',
  'search.start': 'Type a word in the search bar to search this store.',
  'search.seeAll': 'See all',
  'search.failed': 'This list could not be searched.',
  'menu.error.titleRequired': 'Give the menu a title.',
  'menu.error.handleInvalid': 'A handle can hold lowercase letters, digits and hyphens only.',
  'menu.error.tooDeep': 'A menu can nest {levels} levels deep. Move the deepest items up a level.',
  'menu.error.labelRequired': 'Every menu item needs a label.',
  'menu.error.repeated': '"{title}" is in this menu twice. Remove one of them.',
  'menu.error.badLink': '"{url}" is not a link visitors can follow. Use a web address, mailto: and an email, or #.',
  'home.start': 'What would you like to do first?',
  'home.news': 'Here is what is new on your site.',
  'home.actions': 'Quick actions',
  'home.waiting': 'Waiting for you',
  'home.waiting.none': 'Nothing is waiting for you.',
  'home.uncounted': 'Could not be counted',
  'home.left': 'Still to set up',
  'home.all': 'View all',
  'home.begin': 'Start',
  'setup.addProduct.action': 'Add product',
  'setup.writePost.action': 'Write a post',
  'setup.design.label': 'Choose your design',
  'setup.design.description': 'Pick a theme you like, then make it your own.',
  'setup.design.action': 'Choose a theme',
  'setup.nameStore.action': 'Add a name',
  'setup.payments.action': 'Set up payments',
  'setup.menu.label': 'Add a menu',
  'setup.menu.description': 'It helps readers find their way around your site.',
  'setup.menu.action': 'Edit menus',
  'setup.domain.action': 'Add a domain',
  'setup.writePage.action': 'Write a page',
  'setup.openStore.action': 'Open the store',
  'dashboard.content.recent-posts.label': 'Recent blog posts',
  'dashboard.content.comments-waiting.label': 'Comments to approve',
  'dashboard.content.draft-posts.label': 'Drafts to finish',
  'dashboard.content.new-post.label': 'New post',
  'dashboard.content.new-page.label': 'New page',
  'dashboard.files.upload.label': 'Upload files',
  'dashboard.storefront.messages-waiting.label': 'Unread messages',
  'dashboard.storefront.view-store.label': 'View your store',
  'menus.column.items': 'Menu items',
  'list.count': '{count} {items}',
  'dashboard.empty.title': 'Nothing to show yet',
  'dashboard.empty.body': 'Cards appear here as features are turned on for this store. If you expected some, ask an administrator to check your permissions.',
  'dashboard.unavailable': 'This could not be worked out. Reload the page to try again.',
  'dashboard.failed': 'What is happening in this store could not be read. Reload the page to try again.',
  'dashboard.day': '{count} day',
  'dashboard.days': '{count} days',
  'dashboard.view': 'View',
  'dashboard.customers.subscribed.label': 'Subscribed to email',
  'dashboard.customers.subscribed.description': 'Only these may be marketed to.',
  'dashboard.customers.total-analytics.label': 'Customers',
  'dashboard.customers.total.label': 'Customers',
  'dashboard.catalog.unpublished.label': 'Not on any channel',
  'dashboard.catalog.unpublished.description': 'Finished products nobody can buy yet.',
  'dashboard.catalog.total-products.label': 'Products',
  'dashboard.catalog.collections.label': 'Collections',
  'dashboard.catalog.active-products.label': 'Active products',
  'dashboard.catalog.active-products.description': 'Published and buyable right now.',
  'dashboard.catalog.draft-products.label': 'Drafts',
  'dashboard.catalog.draft-products.description': 'Started but not yet live.',
  'dashboard.inventory.needs-attention.label': 'Out of stock',
  'dashboard.inventory.needs-attention.description': 'Nothing sells while this is above zero.',
  'dashboard.inventory.stocked-positions.label': 'Stocked positions',
  'dashboard.inventory.stocked-positions.description': 'Product-and-location combinations being counted.',
  'dashboard.inventory.out-of-stock.label': 'Out of stock',
  'dashboard.inventory.out-of-stock.description': 'Nothing available to sell at some location.',
  'dashboard.inventory.incoming.label': 'On order',
  'dashboard.inventory.incoming.description': 'Purchase orders placed and not yet fully received.',
  'dashboard.content.published-pages.label': 'Published pages',
  'dashboard.orders.quoted-awaiting-answer.label': 'Quotes awaiting an answer',
  'dashboard.orders.quoted-awaiting-answer.description': 'Priced and sent. Nothing moves until the buyer replies.',
  'dashboard.orders.accepted.label': 'Accepted quotes',
  'dashboard.orders.declined.label': 'Declined',
  'dashboard.orders.declined.description': 'Worth reading before changing prices.',
  'dashboard.orders.awaiting-quote.label': 'Awaiting a quote',
  'dashboard.orders.awaiting-quote.description': 'Submitted by a buyer and not yet priced.',
  'menu.items': 'Menu items',
  'menu.translations.none':
    'This store publishes in {language} only. Add another language to translate this menu.',
  'menu.translations.title': 'Translated menu title',
  'menu.translations.label': 'Label: {item}',
  'menu.translations.unsaved': 'Save the menu first, then translate this item.',
  'translation.addLanguage': 'Add a language in Settings',
  'translation.stale':
    'Someone else changed this while you were translating it. Load it as it is now: what you typed stays, except for items that were removed.',
  'translation.reload': 'Load the current version',
  'translation.replaces': 'Somebody else has saved another text for: {fields}. If you save, yours replaces it.',
  'panel.translations.language': 'Language',
  'panel.translations.original': '{field}: the original',
  'translation.refused': '{field}: {reason}',
  'menu.empty': 'This menu is empty, so nothing shows in your storefront navigation.',
  'product.section.pricing': 'Pricing',
  'product.section.organization': 'Product organization',
  'product.pricing.help':
    'Amounts are stored as exact integer minor units in {currency}; what you type is parsed, never rounded through a float.',
  'product.status.help':
    'Publishing is a rule-checked transition: archived products must be unarchived first, and a product with no price cannot go live.',
  'product.conflict': '{error} Reload to see the current version, then reapply your change.',
  'product.when.now': 'just now',
  'product.when.minutes': '{count} min ago',
  'product.when.hours': '{count}h ago',
  'product.when.days': '{count}d ago',
  'receiving.field.received': 'Received',
  'receiving.field.received.help': 'Total received',
  'draft.field.product': 'Product',
  'request.field.price': 'Your price per unit ({currency})',
  'request.section.items': 'Items ({count})',
  'request.section.note': 'Buyer note',
  'request.section.buyer': 'Buyer',
  'catalog.field.name': 'Name',
  'catalog.field.description': 'Description',
  'catalog.field.line': 'Line',
  'catalog.field.code': 'Code',
  'catalog.field.currency': 'Currency',
  'catalog.field.name.help':
    'What you and your merchants will call it. Its address is made from this and does not change if you rename it.',
  'catalog.field.description.help': 'Optional. What is in it, and who it is for.',
  'catalog.column.updated': 'Updated',
  'app.function.runsAt': 'Runs at',
  'store.home.products': 'Products',
  'store.home.active': 'Active',
  'store.home.drafts': 'Drafts',
  'customer.field.firstName': 'First name',
  'customer.field.lastName': 'Last name',
  'customer.field.email': 'Email',
  'customer.field.phone': 'Phone',
  'customer.field.taxExempt': 'Tax exempt',
  'customer.field.email.help':
    'Email identifies the shopper and is how records are deduplicated; changing it is a merge, not an edit.',
  'customer.section.marketing': 'Marketing',
  'customer.section.activity': 'Activity',
  'customer.consent.sms': 'SMS',
  'app.version.notes': 'Release notes',
  'app.version.notes.help': 'Merchants see this when a wider release asks them to approve it again.',
  'app.version.webhooks': 'Webhooks API version',
  'app.version.webhooks.help':
    'The payload shape this release expects. Pinned per version, so moving does not change deliveries for merchants on an older one.',
  'app.version.name': 'Version name',
  'app.scope.needsApproval': '{name} (needs approval)',
  'scope.reason': 'Reason',
  'scope.reason.help':
    'Required to deny. The partner reads this, so it should say what would change the answer.',
  'app.logs.filter.type': 'Type',
  'app.logs.filter.outcome': 'Outcome',
  'app.logs.column.when': 'When',
  'app.logs.column.type': 'Type',
  'app.logs.column.request': 'Request',
  'app.logs.column.status': 'Status',
  'app.logs.column.took': 'Took',
  'app.logs.column.store': 'Store',
  'article.field.content': 'Content',
  'article.field.content.help': 'Publishing needs content.',
  'article.field.publishDate': 'Publish date',
  'article.field.publishDate.help': 'Leave empty to publish immediately. A future date schedules it.',
  'explorer.field.area': 'Area',
  'explorer.field.path': 'Path',
  'explorer.field.path.help': 'Replace anything in braces with a real id.',
  'explorer.field.body': 'Body',
  // The operator's stores and users.
  'access.denied.storeSuspended': 'This store is suspended. Contact support to find out more.',
  'store.suspended.title': '{name} is suspended',
  'store.suspended.body': 'Its admin and its online store are unavailable, and nothing in it has been deleted. To find out why, or to have it reactivated, write to us.',
  'store.suspended.bodyNoAddress': 'Its admin and its online store are unavailable, and nothing in it has been deleted. Whoever runs this platform can tell you why, and reactivate it.',
  'store.suspended.others': 'Open another store',
  'store.notYours.title':
    'You cannot open this store',
  'store.notYours.body':
    'Your account has no access to “{handle}”. No other store was opened instead.',
  'store.notYours.others':
    'See your stores',
  'platform.stores.title': 'Stores',
  'platform.stores.singular': 'store',
  'platform.stores.plural': 'stores',
  'platform.stores.this': 'this store',
  'platform.stores.notFound.body': 'Check the address, or find the store in the list.',
  'platform.stores.notFound.action': 'See all stores',
  'platform.users.title': 'Users',
  'platform.users.singular': 'user',
  'platform.users.plural': 'users',
  'platform.users.operator': 'Operator',
  'platform.users.you': 'You',
  'platform.signup.title': 'Who can create an account?',
  'platform.signup.save': 'Save',
  'platform.signup.now.anyone': 'New accounts: anyone',
  'platform.signup.now.invited': 'New accounts: invited people only',
  'platform.signup.anyone': 'Anyone',
  'platform.signup.anyone.help': 'Whoever can open the sign-up page can make an account and a store of their own.',
  'platform.signup.invited': 'Invited people only',
  'platform.signup.invited.help': 'The sign-up page is closed. A new account needs an invitation from a store or an organization. People who have an account keep it.',
  'platform.column.store': 'Store',
  'platform.column.stores': 'Stores',
  'platform.column.organization': 'Organization',
  'platform.column.status': 'Status',
  'platform.column.created': 'Created',
  'platform.column.user': 'User',
  'platform.column.action': 'Action',
  'platform.storeStatus.active': 'Active',
  'platform.storeStatus.paused': 'Suspended',
  'platform.storeStatus.closed': 'Closed',
  'platform.userStatus.active': 'Active',
  'platform.userStatus.invited': 'Invited',
  'platform.userStatus.suspended': 'Suspended',
  'platform.userStatus.closed': 'Closed',
  'platform.membershipStatus.pending':
    'Invitation pending',
  'platform.membershipStatus.undelivered': 'Invitation not delivered',
  'platform.membershipStatus.revoked': 'Removed',
  'platform.domainStatus.verified': 'Verified',
  'platform.domainStatus.pending': 'Pending',
  'platform.domainStatus.failed': 'Failed',
  'platform.domain.primary': 'Primary',
  'platform.decidedBy.platform': 'Platform',
  'platform.decidedBy.store': 'Store',
  'platform.decidedBy.plan': 'Plan',
  'platform.decidedBy.default': 'Default',
  'platform.decidedBy.undecided': 'Never decided',
  'platform.stores.modules': 'Modules',
  'platform.stores.module.on': 'On for this store',
  'platform.stores.module.off': 'Off for this store',
  'platform.stores.module.decidedBy': 'Decided by: {who}',
  'platform.stores.module.public': 'Released to every store.',
  'platform.stores.module.offEverywhere': 'Off for every store.',
  'platform.stores.module.undecided': 'Nobody has released it yet.',
  'platform.stores.module.listed': 'Released to selected stores, and this store is one of them.',
  'platform.stores.module.notListed': 'Released to selected stores, and this store is not one of them.',
  'platform.stores.module.waiting': 'This store is on its list and will have it once it is released to selected stores.',
  'platform.stores.module.changeRelease': 'Change the release of {module}',
  'platform.stores.module.give': 'Give access',
  'platform.stores.module.give.name': 'Give {store} access to {module}',
  'platform.stores.module.given': '{store} now has access to {module}.',
  'platform.stores.module.remove': 'Remove access',
  'platform.stores.module.remove.name': 'Remove {store}’s access to {module}',
  'platform.stores.module.remove.title': 'Remove {module} from {store}?',
  'platform.stores.module.remove.body':
    '{store} loses {module} at once: its admin screens, and what it shows on the online store. Other stores are not affected and nothing is deleted.',
  'platform.stores.module.taken': '{store} no longer has access to {module}.',
  'platform.stores.module.conflict': 'Nothing was changed for this store. Load the current state to see theirs, then try again.',
  'platform.stores.summary': 'Summary',
  'platform.stores.owner': 'Owner',
  'platform.stores.noOwner': 'No active owner',
  'platform.stores.plan': 'Plan',
  'platform.stores.noPlan': 'No plans are set up yet',
  'platform.stores.domains': 'Domains',
  'platform.stores.noDomains': 'No domain connected',
  'platform.stores.history': 'Operator history',
  'platform.stores.history.empty': 'No operator has changed this store.',
  'platform.stores.history.by': '{actor}, {at} UTC',
  'platform.stores.suspendedBanner': 'This store is suspended',
  'platform.stores.noReason': 'No reason was recorded.',
  'platform.action.store.suspended': 'Suspended',
  'platform.action.store.reactivated': 'Reactivated',
  'platform.suspend': 'Suspend',
  'platform.reactivate': 'Reactivate',
  'platform.cancel': 'Cancel',
  'platform.tenancy.reason.help': 'Kept in the operator history. Merchants and visitors do not see it.',
  'platform.stores.suspend.title': 'Suspend {name}?',
  'platform.stores.suspend.body': 'Its online store and its admin stop at once, for everyone who works there. Nothing is deleted.',
  'platform.stores.reactivate.title': 'Reactivate {name}?',
  'platform.stores.reactivate.body': 'Its online store and its admin open again at once.',
  'platform.users.suspend.title': 'Suspend {name}?',
  'platform.users.suspend.body': 'They are signed out everywhere and cannot sign in again. Their stores stay open.',
  'platform.users.reactivate.title': 'Reactivate {name}?',
  'platform.users.reactivate.body': 'They can sign in again. Sessions that were ended stay ended.',
  'platform.refusal.reasonRequired': 'Enter a reason.',
  'platform.refusal.reasonTooLong': 'Keep the reason under {max} characters.',
  'platform.refusal.unknownFilter': '“{filter}” is not supported here.',
  'platform.refusal.storeNotFound': 'That store does not exist.',
  'platform.refusal.userNotFound': 'That user does not exist.',
  'platform.refusal.storeStatus': 'This store’s status has already changed. Reload the page to see it.',
  'platform.refusal.userStatus': 'This user’s status has already changed. Reload the page to see it.',
  'platform.refusal.self': 'You cannot suspend your own account.',
  'platform.refusal.lastOperator': 'This is the last operator who can manage users, so the account cannot be suspended.',
  'platform.reason': 'Reason',
  'platform.modules.reason.help':
    'Recorded against the module, so the next operator knows why it is off.',
  'platform.apps.column.app': 'App',
  'platform.apps.column.status': 'Status',
  'platform.apps.column.stores': 'Stores',
  'auth.field.email': 'Email',
  'auth.field.password': 'Password',
  'auth.field.password.confirm': 'Confirm password',
  'auth.field.password.new': 'New password',
  'auth.field.password.create': 'Create a password',
  'auth.field.password.help': 'At least {min} characters, and not your email address.',
  'auth.field.firstName': 'First name',
  'auth.field.lastName': 'Last name',
  'auth.field.recovery': 'Recovery code',
  'auth.field.verification': 'Authentication code',
  'auth.signup.email.title': 'Create your account',
  'auth.signup.email.sub': 'Start with your email address. You will use it to log in to {brand}.',
  'auth.haveAccount': 'Already have an account?',
  'auth.login.do': 'Log in',
  'store.create.title': 'Create your store',
  'auth.signup.store.title': 'Create your account',
  'auth.signup.store.sub': 'Set up your store on {brand}. No card required.',
  'auth.signup.partner.title': 'Create an account',
  'auth.signup.partner.sub': 'Your account will allow you to partner with {brand}.',
  'auth.invitedOnly.title': 'Accounts are by invitation',
  'auth.invitedOnly.body': 'You cannot sign up here on your own. If somebody invited you, open the link in the email they sent. If you already have an account, log in.',
  'auth.invitedOnly.who': 'No invitation yet? Ask somebody who manages the users of a store or an organization on {brand} to invite you.',
  'auth.invitedOnly.note': 'New accounts are by invitation. If you were invited, open the link in that email first.',
  'store.start.post': 'Write a blog post',
  'store.start.page': 'Build a page',
  'store.start.design': 'Choose a design',
  'store.start.sell': 'Add a product to sell',
  'store.create.defaultName': 'My Store',
  'store.create.submit': 'Create store',
  'store.create.creating': 'Creating…',
  'store.create.skip': 'I’ll do this later',
  'store.create.private': 
    'Your new store is private: nobody can visit it yet. Open it to everyone, or give visitors a password, under Online Store > Preferences.',
  'store.create.name': 'What should we call your store?',
  'store.create.name.help': 'You can change this at any time. We will pick a web address for you.',
  'createOrg.businessName.help': 'This is how your business appears to {brand} merchants.',
  'createForm.help.empty': 'Nothing to choose from yet — add one in Settings first.',
  'themes.editor.search': 'Search {noun}',
  'themes.editor.noun.products': 'products',
  'themes.editor.noun.collections': 'collections',
  'themes.editor.noun.pages': 'pages',
  'themes.editor.noun.blogs': 'blogs',
  'themes.editor.noun.articles': 'blog posts',
  'themes.editor.noun.menus': 'menus',
  'themes.editor.noun.records': 'records',
  'import.column.line': 'Line',
  'import.column.product': 'Product',
  'import.column.result': 'Result',
  'webhooks.monitor.topic': 'Topic',
  'webhooks.monitor.endpoint': 'Endpoint',
  'webhooks.monitor.store': 'Store',
  'webhooks.monitor.state': 'State',
  'webhooks.monitor.outcome': 'Outcome',
  'webhooks.monitor.attempts': 'Attempts',
  'webhooks.monitor.when': 'When',
  'partnerStores.column.store': 'Store',
  'partnerStores.column.access': 'Access',
  'partnerStores.column.reach': 'What you can reach',

  /**
   * The three merchant detail screens whose field labels were keyed and whose
   * remaining sentences were not. Headings without the body beside them is the
   * half-translated state **B81-005** named on OrderDetail; these keys finish
   * that screen and the two beside it.
   */
  'order.placed.notRecorded': 'Not recorded',
  'order.payment.subtotal': 'Subtotal',
  'order.payment.discount': 'Discount',
  'order.payment.discountCode': 'Discount · {code}',
  'order.payment.delivery': 'Delivery',
  'order.payment.tax': 'Tax',
  'order.tax.notCalculated': 'Not calculated',
  'order.tax.notApplicable': 'Not applicable',
  'order.customer.noEmail': 'No email recorded',
  'order.customer.email': 'Email customer',
  'customer.marketing.help':
    'Only an explicit subscription permits marketing. “Not asked” and “pending” are not consent, and this is changed on its own rather than with the rest of the form.',
  'customer.consent.set': '{channel} consent set to {state}.',
  'customer.consent.subscribe': 'Subscribe',
  'customer.consent.unsubscribe': 'Unsubscribe',
  'customer.consent.unreachable.email':
    'No email address on file — subscribing would send nothing, so it is refused.',
  'customer.consent.unreachable.sms':
    'No phone number on file — subscribing would send nothing, so it is refused.',
  'customer.activity.account': 'Account',
  'request.lines.none': 'No items on this request yet.',
  'request.subtotal.excludes': 'Excludes tax and delivery — this platform does not price either yet.',
  'request.buyer.noName': 'No name',
  'request.buyer.noEmail': 'No email',
  'request.buyer.submitted': 'Submitted {date}',
  'request.quote.validUntil':
    'Quote valid until {date}. After that the buyer must ask for a new one.',
  'request.action.submit': 'Submit',
  'request.action.sendQuote': 'Send quote',
  'request.action.priceFirst': 'Price every line first.',
  'request.action.accept': 'Record acceptance',
  'request.action.decline': 'Decline',
  'request.accepted.later':
    'Accepted. Turning this into an order needs checkout and payment, which are a later phase.',
  'request.submitted': 'Submitted.',
  'request.quoteSent': 'Quote sent.',
  'request.accepted': 'Accepted.',
  'request.line.list': '{quantity} × {price} list',
  'request.line.discounted': 'Discounted',
  'request.line.update': 'Update',
  'request.line.setPrice': 'Set price',
  'request.line.quoted': 'Quoted {price} each · {total}',
  'request.extension.delivery': 'Delivery estimate',

  // The operator's module releases, and the landing page that leads to them.
  'platform.nav.stores': 'Stores',
  'platform.nav.users': 'Users',
  'platform.home.title': 'Platform',
  'platform.home.subtitle': 'Everything here acts across stores.',
  'platform.home.releases': 'Module releases',
  'platform.home.modules': 'Choose which stores can use each module.',
  'platform.home.stores': 'Find any store on the platform.',
  'platform.home.users': 'Find any person with an account.',
  'platform.home.apps': 'See every app, and suspend one.',
  'platform.home.reviews': 'Answer apps asking for sensitive access.',
  'platform.home.explorer': 'Try the API as an operator.',
  'platform.resource.modules': 'the modules',
  'platform.resource.module': 'this module',
  'platform.resource.stores': 'the stores',
  // Signed-out screens.
  'error.serverFailed': 'Something went wrong on our side. Try again in a moment.',
  'signIn.passkey': 'Sign in with passkey',
  'auth.continueWithEmail': 'Continue with email',
  'auth.useAuthenticator': 'Use your authenticator instead',
  'auth.useRecoveryCode': 'Use a recovery code',
  'auth.forgotPassword': 'Forgot password?',
  'auth.changeEmail.long': 'Change email',
  'auth.newHere': 'New to {brand}?',
  'auth.getStarted': 'Get started',
  'auth.mfa.title': 'Check your authenticator app',
  'auth.mfa.title.recovery': 'Use a recovery code',
  'auth.emailAddress': 'Email address',
  'auth.changeEmail': 'Change',
  'auth.createAccount': 'Create account',
  'auth.resetSent.help': 'The link works for 30 minutes and only once. If it does not arrive, check the address and try again.',
  'auth.backToSignIn': 'Back to sign in',
  'auth.emailMeLink': 'Email me a link',
  'auth.askNewLink': 'Ask for a new link',
  'auth.signsOutElsewhere': 'Changing your password signs you out everywhere else.',
  'auth.changePassword': 'Change password',
  'auth.invitation': 'Your invitation',
  'auth.confirmEmail': 'Confirm your email',
  'auth.error.credentials': 'Incorrect email or password.',
  'auth.error.inactive': 'This account is not active.',
  'auth.error.invitedOnly': 'New accounts are by invitation only. If you were invited, open the link in that email.',
  'auth.error.codeUsed': 'That code has been used. Wait for the next one in your app.',
  'auth.error.codesPaused':
    'Too many wrong codes were entered for this account. Codes from your app work again in {minutes} min. To get in now, use a recovery code, or reset your password and enter a new code.',
  'auth.error.startAgain': 'This sign-in is no longer open. Start again.',
  'auth.link.invalid': 'That link is not valid. Ask for a new one.',
  'auth.link.expired': 'That link has expired. Ask for a new one.',
  'auth.link.used': 'That link has already been used. Ask for a new one if you still need it.',
  'auth.link.revoked': 'That link is no longer valid — a newer one was sent. Use the most recent email.',
  'invitation.for': 'This invitation is for {email}.',
  'invitation.haveAccount': 'You already have an account, so there is nothing to set up — accepting adds this organization to it.',
  'invitation.setPassword': 'Set password and join',
  'invitation.accept': 'Accept invitation',
  'invitation.error.closed': 'That invitation is no longer open.',
  'invitation.error.invalid': 'That invitation link is not valid.',
  'invitation.error.used': 'That invitation has already been used.',
  'invitation.error.expired': 'That invitation has expired. Ask for a new one.',
  'invitation.error.withdrawn': 'That invitation was withdrawn.',
  'invitation.error.password': 'Choose a password so you can sign in.',
  'password.advice.minimum': 'Must be at least {min} characters.',
  'password.advice.strong': 'Long enough to be hard to guess.',
  'password.advice.more': 'A few more characters would make this stronger.',
  'password.advice.longer': 'Longer is better than more symbols.',
  'password.advice.phrase': 'Longer is better than more symbols — try a phrase you will remember.',
  'platform.retry': 'Try again',
  'platform.retrying': 'Trying again…',
  // --- blog and page screens (the shared form, lists and bulk actions) ---
  'cms.cancel': 'Cancel',
  'platform.leave.title': 'Leave without saving?',
  'platform.leave.body': 'Your changes to this page have not been saved.',
  'platform.leave.stay': 'Keep editing',
  'platform.leave.confirm': 'Leave without saving',
  'part.unread': 'This could not be loaded, so it is not shown. What is saved has not changed.',
  'part.unread.kept.title': '{part}: unsaved text is kept on this device',
  'part.unread.kept': 'It can be offered once this part has loaded. Try again in a moment.',
  'nav.unread.menu': 'The menu could not be loaded.',
  'unsaved.device.title': 'Unsaved text from {when}',
  'unsaved.device.translation': 'Unsaved translation from {when}: {language}',
  'unsaved.device.languages': 'There is an unsaved translation in another language',
  'unsaved.device.body': 'It was kept on this device when this form was closed without saving. Put it back to go on from there. Nothing is saved until you save.',
  'unsaved.device.behind': 'This has been saved or changed since, so the text is not put back over it. Copy it if you still need it.',
  'unsaved.device.locked': 'You may not change this any more, so the text is not put back. Copy it if you still need it.',
  'unsaved.device.partly': 'Part of it has been saved or changed since. That part is not put back, but you can copy it.',
  'unsaved.device.left': 'Not put back: {fields}',
  'unsaved.device.emptied': '(empty)',
  'unsaved.device.reloaded.title': 'Your version from before the reload, {when}',
  'unsaved.device.reloaded.body': 'It is older than what is saved now. If you put it back and save, it replaces what somebody else has saved in the same place. You can also copy the text and add what is missing.',
  'richtext.image.missing': 'This picture cannot be shown.',
  'richtext.image.missing.readers': 'If it was deleted from Files, visitors see nothing in its place.',
  'unsaved.device.restore': 'Put it back',
  'unsaved.device.copy': 'Copy the text',
  'unsaved.device.delete': 'Delete it',
  // What an operator calls each module. English repeats the manifest; a test holds them equal.
  'platform.moduleName.platform': 'Platform',
  'platform.moduleAbout.platform':
    'Module availability and layered settings — the controls an operator uses.',
  'platform.moduleName.apps': 'Apps',
  'platform.moduleAbout.apps':
    'Third-party apps, their installations, and the tokens they call with.',
  'platform.moduleName.auth': 'Identity',
  'platform.moduleAbout.auth':
    'Users, organizations, business entities, stores, memberships and roles.',
  'platform.moduleName.billing': 'App billing',
  'platform.moduleAbout.billing':
    'How third-party apps charge merchants through the platform.',
  'platform.moduleName.functions': 'Functions',
  'platform.moduleAbout.functions':
    'Third-party WebAssembly running on a sandboxed tier (§22.3).',
  'platform.moduleName.storefront': 'Online store',
  'platform.moduleAbout.storefront':
    'The public storefront: themes, templates and the URLs customers arrive on.',
  'platform.moduleName.ads': 'App ads',
  'platform.moduleAbout.ads':
    'Requests from partners to promote their apps, and the platform’s answer.',
  'platform.moduleName.catalog': 'Catalog',
  'platform.moduleAbout.catalog':
    'Products, variants and collections for a store.',
  'platform.moduleName.catalogs': 'Catalogs',
  'platform.moduleAbout.catalogs':
    'What a partner offers: sets of products packaged for the merchants they work with.',
  'platform.moduleName.checkout': 'Checkout',
  'platform.moduleAbout.checkout':
    'The last step between a basket and an order: address, delivery, payment.',
  'platform.moduleName.content': 'Content',
  'platform.moduleAbout.content':
    'Pages and merchant-defined content types.',
  'platform.moduleName.customers': 'Customers',
  'platform.moduleAbout.customers':
    'Shoppers, their consent state, addresses and segments.',
  'platform.moduleName.delivery': 'Delivery',
  'platform.moduleAbout.delivery':
    'How things get to a customer: the rates a merchant sets and the carriers that quote them.',
  'platform.moduleName.developer': 'Developer',
  'platform.moduleAbout.developer':
    'What a builder does: the apps they build and the catalogs they publish.',
  'platform.moduleName.discounts': 'Discounts',
  'platform.moduleAbout.discounts':
    'Codes a shopper types at checkout, and what comes off the basket.',
  'platform.moduleName.distribution': 'Distribution',
  'platform.moduleAbout.distribution':
    'What a partner sells: referrals they put forward, themes they list, and what they are paid.',
  'platform.moduleName.files': 'Files',
  'platform.moduleAbout.files':
    'The media library: what a merchant has uploaded, and where it is stored.',
  'platform.moduleName.giftCards': 'Gift cards',
  'platform.moduleAbout.giftCards':
    'Balances a shop has already been paid for, spent down at checkout.',
  'platform.moduleName.inventory': 'Inventory',
  'platform.moduleAbout.inventory':
    'Locations, stock levels, purchase orders and transfers.',
  'platform.moduleName.orders': 'Requests',
  'platform.moduleAbout.orders':
    'Requests for quote: what a buyer asked for, and what the merchant offered.',
  'platform.moduleName.payments': 'Payments',
  'platform.moduleAbout.payments':
    'Payment providers a merchant installs, and the sessions that move money through them.',

  'platform.modules.subtitle':
    'Choose which stores can use each module. A store cannot turn on a module it has not been given.',
  'platform.modules.singular': 'module',
  'platform.modules.plural': 'modules',
  'platform.modules.tab.all': 'All',
  'platform.modules.column.module': 'Module',
  'platform.modules.column.reach': 'Available to',
  'platform.modules.alwaysOn': 'Always on',
  'platform.module.blocked': 'This cannot be saved yet',
  'platform.module.blocked.check': 'Check again',
  'platform.modules.search': 'Search modules',
  'platform.modules.state.off': 'Off',
  'platform.modules.state.selected': 'Selected stores',
  'platform.modules.state.public': 'Public',
  'platform.modules.count': 'Showing {shown} of {total}',
  'platform.modules.none': 'No modules found',
  'platform.modules.none.help': 'Try another search or release state.',
  'platform.modules.offBecause': 'Off because: {reason}',
  'platform.modules.fixed': 'This module cannot be switched.',
  'platform.modules.fixed.noReason':
    'The platform needs it to run and to turn other modules back on.',
  // Why a module has no switch. English repeats the API; a test holds them equal.
  'platform.moduleFixed.platform': 'This is the module that turns modules on and off.',
  'platform.moduleFixed.auth': 'Nobody could sign in without it, including to turn it back on.',
  'platform.modules.reach.off': 'No store',
  'platform.modules.reach.public': 'Every store',
  'platform.modules.stores.one': '1 store',
  'platform.modules.stores.many': '{count} stores',
  'platform.module.notFound': 'No module with that name is loaded on this platform.',
  'platform.module.release': 'Release',
  'platform.module.release.off.help': 'No store can use this module.',
  'platform.module.release.selected.help': 'Only the stores you list can use it.',
  'platform.module.release.public.help': 'Every store can use it.',
  'platform.module.reason': 'Reason for turning it off',
  'platform.module.reason.missing': 'Give a reason before turning this module off.',
  'platform.module.listSavedOnly': 'The store list was saved. The release state was not changed.',
  'platform.module.about': 'Reach and dependencies',
  'platform.module.dependsOn': 'Depends on',
  'platform.module.dependsOn.none': 'This module does not depend on any other.',
  'platform.module.requiredBy': 'Needed by',
  'platform.module.requiredBy.none': 'No other module depends on this one.',
  'platform.impact.title': 'When you save',
  'platform.impact.losing.none': 'No store loses access.',
  'platform.impact.losing.all': 'Every store loses access.',
  'platform.impact.losing.allExcept': 'Every store loses access except: {names}.',
  'platform.impact.losing.allExcept.count':
    'Every store loses access except: {names} and {count} more.',
  'platform.impact.losing.allExcept.more':
    'Every store loses access except: {names} and the others on the list.',
  'platform.impact.losing.allExcept.unlisted':
    'Every store loses access except those already on the list.',
  'platform.impact.losing.named': 'These stores lose access: {names}.',
  'platform.impact.losing.named.count': 'These stores lose access: {names} and {count} more.',
  'platform.impact.losing.named.more':
    'These stores lose access: {names} and the others on the list.',
  'platform.impact.losing.named.unlisted': 'Every store on the list loses access.',
  'platform.impact.gaining.all': 'Every store gains access.',
  'platform.impact.gaining.allExcept': 'Every store gains access. These already have it: {names}.',
  'platform.impact.gaining.allExcept.count':
    'Every store gains access. These already have it: {names} and {count} more.',
  'platform.impact.gaining.allExcept.more':
    'Every store gains access. These already have it: {names} and the others on the list.',
  'platform.impact.gaining.allExcept.unlisted': 'Every store not already on the list gains access.',
  'platform.impact.gaining.named': 'These stores gain access: {names}.',
  'platform.impact.gaining.named.count': 'These stores gain access: {names} and {count} more.',
  'platform.impact.gaining.named.more':
    'These stores gain access: {names} and the others on the list.',
  'platform.impact.gaining.named.unlisted': 'Every store on the list gains access.',
  'platform.impact.dependents':
    'These modules depend on it: {names}. The change is refused while one of them is released to a store that would lose it, so change those first.',
  'platform.impact.dependents.none': 'No other module depends on it.',
  'platform.confirm.cancel': 'Cancel',
  'platform.confirm.off': 'Turn off {name}?',
  'platform.confirm.off.action': 'Turn off',
  'platform.confirm.selected': 'Release {name} to the selected stores only?',
  'platform.confirm.selected.action': 'Save release',
  'platform.confirm.public': 'Release {name} to every store?',
  'platform.confirm.public.action': 'Release to every store',
  'platform.picker.title': 'Selected stores',
  'platform.picker.pending': 'Stores to add when you save',
  'platform.picker.toAdd': 'Not saved yet',
  'platform.picker.toRemove': 'Will be removed',
  'platform.picker.searchList': 'Search selected stores',
  'platform.picker.empty': 'No stores are on the list yet.',
  'platform.picker.noMatch': 'No stores match “{query}”.',
  'platform.picker.more': 'Show more stores',
  'platform.picker.results': 'Stores found',
  'platform.picker.add': 'Find a store to add',
  'platform.picker.add.help':
    'Search by store name, handle or organization.',
  'platform.picker.add.action': 'Add',
  'platform.picker.add.name': 'Add {name}',
  'platform.picker.listed': 'On the list',
  'platform.picker.listed.name': '{name} is on the list',
  'platform.picker.remove': 'Remove',
  'platform.picker.remove.name': 'Remove {name}',
  'platform.picker.undo': 'Undo',
  'platform.picker.undo.name': 'Undo the change to {name}',
  'platform.picker.said.added': '{name} will be added when you save.',
  'platform.picker.said.removed': '{name} will be removed when you save.',
  'platform.picker.said.undone': 'The change to {name} was undone.',
  'platform.resource.history': 'the history',
  'platform.resource.apps': 'the apps',
  'platform.resource.reviews': 'the scope requests',
  'platform.resource.reference': 'the API reference',
  'platform.history.title': 'History',
  'platform.history.utc': 'Newest first. Times are in UTC.',
  'platform.history.empty': 'No changes have been recorded for this module.',
  'platform.history.more': 'Show older changes',
  'platform.history.stateChanged': 'Changed from {from} to {to}',
  'platform.history.reasonChanged': 'Changed the reason ({state})',
  'platform.history.state.none': 'not set',
  'platform.history.reason': 'Reason: {reason}',
  'platform.history.actor.unknown': 'Person not recorded',
  'platform.history.added.one': 'Added 1 store',
  'platform.history.added.many': 'Added {count} stores',
  'platform.history.removed.one': 'Removed 1 store',
  'platform.history.removed.many': 'Removed {count} stores',
  'platform.search.title': 'Search results',
  'platform.search.for': 'For “{query}”',
  'platform.search.prompt':
    'Type in the search bar to find a module, a store or a person.',
  'platform.search.none': 'Nothing matches “{query}”.',
  'platform.search.allStores': 'See every matching store',
  'platform.search.allUsers': 'See every matching user',
  'platform.modules.state.neverReleased': 'Off, never released',
  'platform.module.neverReleased': 'Nobody has released this module yet. No reason is needed.',
  'platform.module.conflict.title': 'Somebody else changed this module',
  'platform.module.conflict.body':
    'Your changes were not saved and are still on this page. Load the current state to see theirs; your changes will be dropped.',
  'platform.module.conflict.load': 'Load the current state',
  'platform.picker.missing': 'Add at least one store, or choose Off.',
  'platform.apps.empty': 'No apps are registered on this platform.',
  'platform.apps.empty.body': 'An app appears here once a partner has created one.',
  'platform.apps.singular': 'app',
  'platform.apps.plural': 'apps',
  'platform.apps.noScopes': 'No scopes',
  'platform.apps.resume': 'Let it run again',
  'platform.apps.suspend': 'Suspend',
  'platform.apps.suspend.title': 'Suspend {name}',
  'platform.apps.suspend.body.one':
    'This stops the app on the 1 store running it, on its next request. Merchants see the reason on their apps settings, so write it for them.',
  'platform.apps.suspend.body.many':
    'This stops the app on all {count} stores running it, on their next request. Merchants see the reason on their apps settings, so write it for them.',
  'platform.apps.suspend.confirm': 'Suspend everywhere',
  'scopeReview.empty.title': 'Nothing waiting',
  'scopeReview.empty.body':
    'Apps appear here when they ask for a scope that reaches personal data. Until one is approved, the app cannot be published.',
  'scopeReview.partner': '{handle} · partner {partner}',
  'scopeReview.asked': 'Merchants will be asked: “{sentence}”',
  'scopeReview.approve': 'Approve',
  'scopeReview.deny': 'Deny',
  'explorer.warning':
    'Requests are sent with your own session, so you see exactly what your permissions allow, including the refusals. Anything you change here is changed for real.',
  'explorer.area.all': 'All areas',
  'explorer.truncated': 'Showing {shown} of {total}. Narrow by area.',
  'explorer.needs': 'Needs {permission}',
  'explorer.send': 'Send',
  'explorer.placeholder': 'The path still has a placeholder in it.',
  'explorer.response': 'Response',
  'explorer.refused.method': '{method} is not a method the explorer sends.',
  'explorer.refused.path': 'The path must be a path on this API, starting with /.',
  'cms.conflict.title': 'Someone else changed this first',
  'cms.conflict.body': 'What you typed is still here. Copy anything you need, then reload to see the current version.',
  'cms.title.required': 'Enter a title.',
  'cms.body.required': 'Add some content before making this visible.',
  'cms.schedule.set': 'Set visibility date',
  'cms.schedule.edit': 'Edit visibility date',
  'cms.schedule.remove': 'Remove date',
  'cms.schedule.accept': 'Set date',
  'cms.schedule.field': 'Visible from',
  'cms.schedule.until': 'Visible from {date}',
  'cms.schedule.asOf': 'Since {date}',
  'cms.schedule.zone': 'Store time zone: {zone}',
  'cms.schedule.invalid': 'Enter a date and a time.',
  'cms.schedule.past': 'Choose a time in the future, or select Visible to publish now.',
  'articles.visibility.visible': 'Visible',
  'articles.visibility.hidden': 'Hidden',
  'cms.visibility.scheduled': 'Scheduled',
  'cms.listing.edit': 'Edit search engine listing',
  'cms.listing.empty': 'Add a title and content to see how this could look in a search result.',
  'cms.listing.count': '{length} of {max} characters',
  'cms.listing.longTitle': 'Search engines may cut a title longer than {max} characters.',
  'cms.listing.longDescription': 'Search engines may cut a description longer than {max} characters.',
  'cms.redirect.one': 'Create a URL redirect from {from}',
  'cms.redirect.posts': 'Create a URL redirect for the blog posts under {from}',
  'cms.redirect.blog': 'While these are ticked, old links to this blog, its feed, its tag pages and its posts lead to the new addresses in every language.',
  'cms.redirect.blog.one': 'While these are ticked, old links to this blog, its feed, its tag pages and its {count} post lead to the new addresses in every language.',
  'cms.redirect.blog.many': 'While these are ticked, old links to this blog, its feed, its tag pages and its {count} posts lead to the new addresses in every language.',
  'cms.redirect.always': '{from} will redirect to the new address, so existing links keep working.',
  'cms.tags.label': 'Tags',
  'cms.tags.one': 'Tag',
  'cms.tags.help': 'Press Enter to add a tag.',
  'cms.tags.used': 'Frequently used tags',
  'cms.tags.all': 'View all tags',
  'cms.tags.apply': 'Apply changes',
  'cms.tags.search': 'Search tags',
  'cms.tags.noMatch': 'No tag matches that.',
  'cms.tags.tooLong': 'A tag may be {max} characters or fewer.',
  'cms.tags.tooMany': 'A post may have {max} tags or fewer.',
  'cms.image.title': 'Image',
  'cms.image.add': 'Add image',
  'cms.image.change': 'Change',
  'cms.image.remove': 'Remove',
  'cms.image.alt': 'Alt text',
  'cms.image.alt.help': 'Describe the image for people who cannot see it.',
  'cms.organization': 'Organization',
  'cms.author.label': 'Author',
  'cms.author.none': 'No author',
  'cms.blog.label': 'Blog',
  'cms.blog.create': 'Create a new blog',
  'cms.blog.createAction': 'Create blog',
  'cms.blog.current': 'Current blog',
  'cms.blog.first': 'The store’s first blog',
  'cms.excerpt.help': 'A short summary, shown on the blog page and your home page.',
  'cms.template.label': 'Theme template',
  'cms.template.missing': '{name} (not in the live theme)',
  'cms.post.delete': 'Delete blog post',
  'cms.post.delete.title': 'Delete “{title}”?',
  'cms.post.delete.body': 'Readers will no longer be able to open this post. This cannot be undone here.',
  'cms.page.delete': 'Delete page',
  'cms.page.delete.title': 'Delete “{title}”?',
  'cms.page.delete.body': 'Visitors will no longer be able to open this page. This cannot be undone here.',
  'cms.delete.confirm': 'Delete',
  'cms.delete.menuItem': 'One menu item leads here ({menus}). It stays in the menu and will lead nowhere until you change or remove it.',
  'cms.delete.menuItems': '{count} menu items lead here ({menus}). They stay in the menus and will lead nowhere until you change or remove them.',
  'cms.delete.menuItems.unknown': 'If a menu item leads here, it stays in the menu and will lead nowhere until you change or remove it.',
  'cms.delete.failed': 'This was not deleted',
  'cms.saved.post': 'Blog post saved',
  'cms.deleted.post': 'Blog post deleted',
  'cms.deleted.blog': 'Blog deleted',
  'comments.done.delete': 'Comment deleted',
  'cms.blogs.add': 'Add blog',
  'cms.blogs.create': 'Create blog',
  'cms.blogs.delete': 'Delete blog',
  'cms.blogs.delete.title': 'Delete “{title}”?',
  'cms.blogs.delete.body': 'Only a blog with no posts can be deleted. This cannot be undone here.',
  'cms.blogs.move': 'Move its posts to',
  'cms.blogs.move.choose': 'Choose a blog',
  'cms.blogs.move.help': 'The posts are moved first, then this blog is deleted.',
  'cms.comments.label': 'Comments',
  'cms.comments.disabled': 'Disabled',
  'cms.comments.moderated': 'Allowed, pending moderation',
  'cms.comments.open': 'Allowed',
  'cms.column.image': 'Image',
  'cms.column.updated': 'Updated',
  'cms.bulk.visible': 'Set as visible',
  'cms.bulk.hidden': 'Set as hidden',
  'cms.bulk.active': 'Set as active',
  'cms.bulk.draft': 'Set as draft',
  'cms.bulk.addTags': 'Add tags',
  'cms.bulk.removeTags': 'Remove tags',
  'cms.bulk.delete': 'Delete',
  'cms.bulk.delete.title': 'Delete the selected items ({count})?',
  'cms.bulk.delete.body': 'People will no longer be able to open them. This cannot be undone here.',
  'cms.bulk.apply': 'Apply',
  'cms.bulk.done': 'Changes made: {done}.',
  'cms.bulk.partial': 'Changes made: {done}. Not changed: {failed}.',

  // Content — preview, post versions, looking without changing
  'cms.view': 'View',
  'cms.post.title.example': 'e.g., News from the workshop',
  'cms.page.title.example': 'e.g., About us, Contact, Questions',
  'cms.excerpt.edit': 'Edit excerpt',
  'cms.excerpt.empty': 'Add a short summary for the blog page and your home page.',
  'cms.image.drop': 'or drop an image to upload',
  'cms.image.notPicture': 'Only an image can go here.',
  'cms.template.page': 'Template',
  'cms.template.default.article': 'Default blog post',
  'cms.template.default.page': 'Default page',
  'cms.template.default.blog': 'Default blog',
  'cms.template.default.entry': 'Default entry',
  'menus.new': 'Add menu',
  'menu.name.example': 'e.g., Footer menu',
  'menu.handle.line': 'Handle: {handle}',
  'menu.handle.change': 'Change the handle',
  'entryEditor.references': 'References',
  'entryEditor.references.one': '1 reference',
  'entryEditor.references.many': '{count} references',
  'entryEditor.field.add': 'Add',
  'entryEditor.field.formatted': 'Formatted text',
  'entryEditor.handle.copy': 'Copy the handle',
  'entryEditor.type.more': 'More about {name}',
  'entryEditor.type.open': 'Edit content type',
  'entryEditor.entries': 'Entries',
  'entryEditor.type.entries': 'View all entries',
  'cms.preview': 'Preview',
  'cms.preview.saved': 'Preview saved version',
  // What somebody without the right to publish is told about something public.
  'content.live.live':
    'This is live on your site, so only somebody who may publish can change or delete it. You can duplicate it and edit the copy.',
  'content.live.scheduled':
    'This will go live by itself, so only somebody who may publish can change or delete it.',
  'content.live.always':
    'This is on your site as soon as it is saved, so only somebody who may publish can change it.',
  'content.live.file':
    'This file is shown on your site, so only somebody who may publish can change or delete it.',
  'files.delete.kept':
    'Files that will be kept: {count}',
  'cms.readOnly.title': 'You can view this, but not change it',
  'cms.readOnly.body': 'Ask whoever manages roles in this store for permission to edit content.',
  'article.versions.note':
    'Restoring brings back the title, content, excerpt and your custom fields only. The post keeps its web address, its visibility and its date. The version you leave is kept, so you can go back again.',

  // Content — a save or a read that got no usable answer
  'cms.tryAgain': 'Try again',
  'cms.signIn': 'Sign in again (opens a new tab)',
  'cms.outOfDate.title': 'Saved, but the rest of this screen may be out of date',
  'cms.save.unreachable':
    'The server could not be reached, so this may not have been saved. Everything you typed is still here.',
  'cms.saved.page': 'Page saved',
  'cms.duplicated.post': 'Blog post duplicated',
  'cms.duplicated.entry': 'Entry duplicated',
  'cms.duplicated.page': 'Page duplicated',
  'cms.deleted.page': 'Page deleted',
  'redirect.saved': 'URL redirect saved',
  'redirect.deleted.one': 'URL redirect deleted',
  'redirect.deleted.many': 'URL redirects deleted',
  'menu.deleted': 'Menu deleted',
  'messages.deleted': 'Message deleted',
  'subscribers.deleted': 'Subscriber removed',
  'cms.create.notKnown':
    'The server did not answer, so it is not known whether this was created. Look in the list in another tab before you try again, or there may be two. Everything you typed is still here.',
  'cms.save.unreadable':
    'The server gave an answer we could not read. You may have been signed out. Everything you typed is still here.',
  'cms.save.signedOut': 'Your session has ended. Sign in again, then come back to this tab. Everything you typed is still here.',
  'cms.save.otherStore':
    'You are now signed in to another store, so nothing was created. Open this store again, then try again. Everything you typed is still here.',
  'cms.save.serverError': 'Something went wrong on the server. Everything you typed is still here.',
  'error.otherStore':
    'This page is open on {store}, but another store is now open in this browser. Nothing was done. Copy anything you typed, then reload this page to return to {store}.',
  'notFound.title': 'This page does not exist',
  'notFound.body': 'The address may be mistyped, or it may lead to something you cannot open.',
  'notFound.home': 'Go to your stores',
  'error.busy': 'The server is busy. Wait {seconds} s, then try again.',
  'error.rateLimited': 'Too many requests in a short time. Wait {seconds} s, then try again.',

  // --- settings and content types: words that used to arrive in English ---
  'field.required': '{label} (required)',
  'createForm.cancel': 'Cancel',
  'createForm.metaobject-definition.submit': 'Save content type',
  'createForm.metaobject-definition.name': 'Name',
  'createForm.metaobject-definition.name.example': 'Author',
  'createForm.metaobject-definition.type': 'Type',
  'createForm.metaobject-definition.type.example': 'author',
  'createForm.metaobject-definition.type.help': 'Lowercase letters, digits and underscores. It cannot change later: entries are stored under it.',
  'createForm.metaobject-definition.firstFieldName': 'First field',
  'createForm.metaobject-definition.firstFieldName.example': 'Full name',
  'createForm.metaobject-definition.firstFieldName.help': 'A definition needs at least one field. Add the rest after saving.',
  'metaobject.entry.create': 'Create entry',
  'metaobject.entry.publish': 'Publish',
  'metaobject.entry.unpublish': 'Unpublish',
  'metaobject.used.unread': 'Where this entry is used could not be read.',
  'metaobject.entry.delete': 'Delete entry',
  'metaobject.entry.delete.title': 'Delete this entry?',
  'metaobject.entry.delete.body': 'This cannot be undone. Content that uses it will no longer show it.',
  'metaobject.type.delete': 'Delete content type',
  'metaobject.type.delete.title': 'Delete “{name}”?',
  'metaobject.type.delete.none': 'It has no entries. This cannot be undone.',
  'metaobject.type.delete.one': 'Its 1 entry is deleted with it. This cannot be undone.',
  'metaobject.type.delete.many': 'Its {count} entries are deleted with it. This cannot be undone.',
  'metaobject.takeDown.title': 'Hide this entry?',
  'metaobject.takeDown.body': 'Visitors will no longer see it in the content below. Making it active again brings it back.',
  'metaobject.takeDown.unknown': 'Where it is used could not be read. Visitors will no longer see it anywhere. Making it active again brings it back.',
  'page.seo.count': '{used} of about {max} characters',
  'page.seo.noDescription': 'No description. Search engines will pick one.',
  'settings.customData.lead': 'Metaobjects are content types you define yourself, such as an author, a recipe or an event.',
  'settings.customData.none': 'No content types are defined yet.',
  'settings.customData.manage': 'Manage content types',
  'metaobject.fieldType.file_reference': 'File',
  'metaobject.fieldType.metaobject_reference': 'Entry',
  'metaobject.fieldType.list.metaobject_reference': 'List of entries',
  'contentType.held.title': 'Some changes here need the right to publish',
  'contentType.held.still':
    'You can still add fields, reorder them, and change their descriptions and rules. The rest is for somebody who may publish: so is deleting the type or a field, and putting back a field that published or scheduled entries still hold values in.',
  'contentType.onStorefront': 'Show on the online store',
  'contentType.onStorefront.help': 'Themes can read active entries, so visitors can see them. Off keeps every entry private.',
  'contentType.hasPages': 'Publish entries as web pages',
  'contentType.hasPages.help': 'Every active entry can be opened by visitors, and one page lists them all.',
  'contentType.hasPages.private': 'The pages stay closed while this type is not shown on the online store.',
  'cms.redirect.tooLong': 'No redirect can be left here, because an address of more than {max} characters is too long for one. Links to the old address stop working.',
  'cms.address.mixed': 'One word here mixes Latin letters with similar ones from another alphabet. That is allowed, but hard to type from memory.',
  'contentType.address': 'Address',
  'contentType.address.help': 'The list is at {path}, and each entry below it.',
  'contentType.address.redirect': 'Redirect the old addresses',
  'contentType.address.redirect.help': 'Links to {from} and to every entry below it keep working and lead to {to}. With many entries this can take a few minutes.',
  'contentType.address.redirect.off': 'Links to {from} and to every entry below it stop working, also those in search results.',
  'contentType.address.moved': 'Every page of this type moves to the new address.',
  'contentType.listTitle': 'Title of the list',
  'contentType.listTitle.help': 'Leave it empty to use the name of the content type.',
  'contentType.order': 'Order of the list',
  'contentType.order.newest': 'Newest first',
  'contentType.order.oldest': 'Oldest first',
  'contentType.order.name': 'By name',
  'contentType.seoTitleKey': 'Title in search results',
  'contentType.seoTitleKey.help': 'The field search engines show as the title of an entry.',
  'contentType.seoTitleKey.none': 'The name of the entry',
  'contentType.seoDescriptionKey': 'Description in search results',
  'contentType.seoDescriptionKey.help': 'The field search engines show under the title.',
  'contentType.seoDescriptionKey.none': 'No description',
  'contentType.thumbnailKey': 'Display thumbnail',
  'contentType.thumbnailKey.help': 'The file field that pictures an entry in lists.',
  'contentType.thumbnailKey.none': 'No picture',
  'contentType.translatable': 'Translate entries',
  'contentType.translatable.help': 'The text of each entry can be written in your store’s other languages.',
  'metaobject.fieldType.date_time': 'Date and time',
  'metaobject.fieldType.link': 'Link',
  'metaobject.fieldType.color': 'Color',
  'metaobject.fieldType.rating': 'Rating',
  'metaobject.fieldType.page_reference': 'Page',
  'metaobject.fieldType.article_reference': 'Blog post',
  'metaobject.fieldType.blog_reference': 'Blog',
  'metaobject.fieldType.mixed_reference': 'Any content',
  'metaobject.fieldType.list.single_line_text': 'List of texts',
  'metaobject.fieldType.list.integer': 'List of whole numbers',
  'metaobject.fieldType.list.decimal': 'List of decimals',
  'metaobject.fieldType.list.date': 'List of dates',
  'metaobject.fieldType.list.date_time': 'List of dates and times',
  'metaobject.fieldType.list.url': 'List of URLs',
  'metaobject.fieldType.list.link': 'List of links',
  'metaobject.fieldType.list.color': 'List of colors',
  'metaobject.fieldType.list.rating': 'List of ratings',
  'metaobject.fieldType.list.file_reference': 'List of files',
  'metaobject.fieldType.list.page_reference': 'List of pages',
  'metaobject.fieldType.list.article_reference': 'List of blog posts',
  'metaobject.fieldType.list.blog_reference': 'List of blogs',
  'metaobject.fieldType.list.mixed_reference': 'List of any content',
  'customField.error.color': '“{field}” must be a color such as #1a2b3c.',
  'customField.error.moment': '“{field}” must be a date and a time.',
  'customField.error.rating': '“{field}” must be from {min} to {max}.',
  'customField.error.reference': 'Choose what “{field}” points at.',
  'customField.error.order': 'Your fields changed in the meantime. Reload this page and put them in order again.',
  'customField.error.pinned': 'You can pin up to {max} fields. Unpin one first.',
  'customField.error.filterable': 'Lists cannot be filtered by this kind of field.',
  'customField.error.uniqueValues': 'Values of this kind cannot be kept unique.',
  'fieldRule.error.unknown': '“{field}” cannot have the rule “{rule}”.',
  'fieldRule.error.whole': 'Use a whole number from {min} to {max}.',
  'fieldRule.error.number': 'Use numbers of the kind this field holds.',
  'fieldRule.error.date': 'Use a full date.',
  'fieldRule.error.order': 'The highest must be above the lowest.',
  'fieldRule.error.list': 'Choose from the list.',
  'fieldRule.error.tooMany': 'Use {max} or fewer.',
  'fieldRule.error.choice': 'Each choice is one line of up to {max} characters.',
  'fieldRule.error.host': '“{host}” is not a domain. Write it like example.com.',
  'fieldRule.error.pattern.tooLong': 'A pattern can have up to {max} characters.',
  'fieldRule.error.pattern.lookAround': 'Patterns cannot look ahead or behind: (?=, (?!, (?<= and (?<! do not work here.',
  'fieldRule.error.pattern.unsupported': 'This pattern is not complete, or uses something that does not work here, such as \\1.',
  'fieldRule.error.pattern.tooLarge': 'This pattern repeats too much. Use smaller counts, such as {1,20}.',
  'fieldRule.value.min': '“{field}” must be {min} or more.',
  'fieldRule.value.max': '“{field}” must be {max} or less.',
  'fieldRule.value.date.min': '“{field}” must be {min} or later.',
  'fieldRule.value.date.max': '“{field}” must be {max} or earlier.',
  'fieldRule.value.date_time.min': '“{field}” is earlier than this field allows.',
  'fieldRule.value.date_time.max': '“{field}” is later than this field allows.',
  'fieldRule.value.minLength': '“{field}” needs {min} characters or more.',
  'fieldRule.value.maxLength': '“{field}” can have up to {max} characters.',
  'fieldRule.value.pattern': '“{field}” does not match the pattern {pattern}',
  'entryImport.export': 'Export',
  'entryImport.import': 'Import',
  'entryImport.title': 'Import entries: {type}',
  'entryImport.file': 'File',
  'entryImport.help': 'Choose a CSV file with one entry a row. The first row names the fields. An entry whose handle is already here is updated; any other row becomes a new entry. An empty cell empties its field; a column left out changes nothing. Nothing is saved until you have seen what would change and confirmed it.',
  'entryImport.limits': 'At most {rows} rows and 1 MB. Files are named by their name in your library or their address in this store; nothing is fetched from other websites.',
  'entryImport.choose': 'Choose a file',
  'entryImport.columns': 'Download the columns',
  'entryImport.history': 'Earlier imports',
  'entryImport.counts': 'New: {created} · Updated: {updated} · Left out: {failed}',
  'entryImport.undo': 'Undo',
  'entryImport.undo.named': 'Undo the import of {file}',
  'entryImport.undo.title': 'Undo this import?',
  'entryImport.undo.body': 'New entries it made are deleted: {created}. Entries it changed go back to what they were: {updated}. If any of them has been changed since, nothing is undone.',
  'entryImport.checking': 'Reading the file. You can leave this page and come back.',
  'entryImport.progress': '{done} of {total} rows are done. You can leave this page and come back.',
  'entryImport.willCreate': 'New entries: {count}',
  'entryImport.willUpdate': 'Entries to update: {count}',
  'entryImport.created': 'New entries: {count}',
  'entryImport.updated': 'Entries updated: {count}',
  'entryImport.unchanged': 'Rows that change nothing: {count}',
  'entryImport.failed': 'Rows left out because of a mistake: {count}',
  'entryImport.heldAsDrafts': 'New entries kept as drafts, because you may not publish: {count}',
  'entryImport.ignored': 'These columns are no field of this content type and are not read',
  'entryImport.nothing': 'There is nothing to import from this file.',
  'entryImport.confirm': 'Import entries ({count})',
  'entryImport.stop': 'Stop',
  'entryImport.problems': 'Mistakes',
  'entryImport.row': 'Row {row}',
  'entryImport.problems.more': 'More rows with mistakes: {count}',
  'entryImport.state.checking': 'Reading',
  'entryImport.state.preview': 'Waiting for you',
  'entryImport.state.queued': 'Waiting',
  'entryImport.state.running': 'Importing',
  'entryImport.state.done': 'Imported',
  'entryImport.state.failed': 'Not imported',
  'entryImport.state.cancelled': 'Stopped',
  'entryImport.state.undoing': 'Undoing',
  'entryImport.state.undone': 'Undone',
  'entryImport.error.empty': 'The file has no rows below its first one.',
  'entryImport.error.tooLong': 'That file is over {max} MB, the most one import can take. Split it into smaller files.',
  'entryImport.error.tooManyRows': 'The file has {count} rows. One import takes {max}: split it into smaller files.',
  'entryImport.error.tooWide': 'The file has more than {max} columns.',
  'entryImport.error.noColumns': 'The first row names no field of this content type. Download the columns to see what they are called.',
  'entryImport.error.columnTwice': 'The column “{column}” is there twice.',
  'entryImport.error.nameUnknown': 'This store has nothing called “{name}” that this field can point to.',
  'entryImport.error.nameTwice': 'Several files are called “{name}”. Use the address of the one you mean.',
  'entryImport.error.handleTwice': 'Row {row} has the same handle.',
  'entryImport.error.valueTwice': 'Row {row} has the same value, and it must be different everywhere.',
  'entryImport.error.notAllowed': 'Whoever started this import may no longer write entries, so it was stopped.',
  'entryImport.error.busy': 'Another import of this store is still at work. Try again when it has finished.',
  'entryImport.error.moved': 'This import has moved on since you opened it. Reload the page to see where it is.',
  'entryImport.error.nothingToUndo': 'This import can no longer be undone. That is possible for 30 days.',
  'entryImport.error.changedSince': 'Entries of this import that were changed or deleted since: {count}. Nothing was undone.',
  'entryImport.error.changedMeanwhile': 'Somebody changed this entry while the import was being undone, so it was left as it is.',
  'entryImport.error.status': 'Write “active” or “draft”. “Published”, “visible” and “hidden” are understood too.',
  'entryImport.exporting': 'Preparing the file…',
  'entryImport.error.tooManyCells': 'This row has {cells} cells for {columns} columns. If a text holds a comma or another separator, put it in quotation marks.',
  'entryImport.error.unknown': 'Something went wrong on the server. This was not imported.',
  'fieldRule.value.patternTime': '“{field}” took too long to check against the pattern {pattern}. Shorten the text, or ask for a simpler pattern.',
  'fieldRule.value.precision': '“{field}” can have up to {max} digits after the point.',
  'fieldRule.value.choices': '“{field}” must be one of: {choices}',
  'fieldRule.value.hosts': '“{field}” must be a link to {hosts}',
  'fieldRule.value.fileKinds': '“{field}” does not take a file of this kind.',
  'fieldRule.value.kinds': '“{field}” does not take content of this kind.',
  'fieldRule.value.listMin': '“{field}” needs {min} values or more.',
  'fieldRule.value.listMax': '“{field}” can have up to {max} values.',
  'customField.error.held': '{count} records hold a value now. Reload this page to see them before you erase anything.',
  'customField.color.pick': 'Pick a color for {name}',
  'customField.link.text': 'Text',
  'customField.link.url': 'Address',
  'customField.list.item': '{name}, value {position}',
  'customField.list.add': 'Add a value',
  'customField.choose.entry': 'Choose an entry',
  'customField.choose.page': 'Choose a page',
  'customField.choose.article': 'Choose a blog post',
  'customField.choose.blog': 'Choose a blog',
  'customField.choose.file': 'Choose a file',
  'customField.add.entry': 'Add entries',
  'customField.add.page': 'Add pages',
  'customField.add.article': 'Add blog posts',
  'customField.add.blog': 'Add blogs',
  'customField.add.file': 'Add files',
  'customField.picker.noTypes': 'Your store has no content types yet.',
  'customField.picker.none.page': 'Your store has no pages yet.',
  'customField.picker.none.article': 'Your store has no blog posts yet.',
  'customField.picker.none.blog': 'Your store has no blogs yet.',
  'customField.more.one': 'View all (1 more)',
  'customField.more.many': 'View all ({count} more)',
  'fieldRule.hint.min': '{value} or more.',
  'fieldRule.hint.max': '{value} or less.',
  'fieldRule.hint.rating': 'From {min} to {max}.',
  'fieldRule.hint.minLength': 'At least {value} characters.',
  'fieldRule.hint.maxLength': 'Up to {value} characters.',
  'fieldRule.hint.pattern': 'Must match {value}',
  'fieldRule.hint.precision': 'Up to {value} digits after the point.',
  'fieldRule.hint.hosts': 'Only links to {value}.',
  'fieldRule.hint.fileKinds': 'Takes: {value}.',
  'fieldRule.hint.kinds': 'Takes: {value}.',
  'fieldRule.hint.listMin': 'At least {value} in the list.',
  'fieldRule.hint.listMax': 'Up to {value} in the list.',
  'fieldRule.fileKinds.image': 'Images',
  'fieldRule.fileKinds.video': 'Videos',
  'fieldRule.fileKinds.audio': 'Audio',
  'fieldRule.fileKinds.document': 'Documents',
  'fieldRule.kinds.entry': 'Entry',
  'fieldRule.kinds.page': 'Page',
  'fieldRule.kinds.article': 'Blog post',
  'fieldRule.kinds.blog': 'Blog',
  'fieldRule.kinds.file': 'File',
  'hiddenField.title': 'Deleted fields that still hold values',
  'hiddenField.lead': 'Nobody sees these values. Add a field with the same key to use them again, or erase them for good.',
  'hiddenField.lead.type': 'Nobody sees these values. Put a field back to use them again, or erase them for good.',
  'hiddenField.holds.none': 'No record holds a value.',
  'hiddenField.holds.one': '1 record holds a value.',
  'hiddenField.holds.many': '{count} records hold a value.',
  'hiddenField.back': 'Put back',
  'hiddenField.erase': 'Erase values',
  'hiddenField.erase.title': 'Erase the values of “{name}”?',
  'hiddenField.erase.body': 'They are also removed from earlier saved versions. This cannot be undone.',
  'contentType.field.rules': 'Description and validation',
  'customField.validation': 'Validation',
  'contentType.fields.help': 'Drag a field to move it. The asterisk makes a field required.',
  'contentType.fieldOptions': 'Field options',
  'contentType.options': 'Content type options',
  'contentType.description.help': 'For whoever chooses between your content types. Visitors do not see it.',
  'contentType.field.removed': '“{name}” is taken off when you save. Its values are kept.',
  'customField.filterable': 'Filter lists by this field',
  'customField.filterable.help': 'Lists in your admin can be narrowed to the records that match.',
  'customField.uniqueValues': 'Every value must be different',
  'customField.uniqueValues.help': 'Two records cannot hold the same value.',
  'customField.pinned': 'Pin to the form',
  'customField.pinned.help': 'Pinned fields are always shown. The others are behind “View all”.',
  'fieldRule.min': 'Lowest',
  'fieldRule.max': 'Highest',
  'fieldRule.min.date': 'Earliest',
  'fieldRule.max.date': 'Latest',
  'fieldRule.min.rating': 'Lowest rating',
  'fieldRule.max.rating': 'Highest rating',
  'fieldRule.minLength': 'Fewest characters',
  'fieldRule.maxLength': 'Most characters',
  'fieldRule.listMin': 'Fewest values in the list',
  'fieldRule.listMax': 'Most values in the list',
  'fieldRule.precision': 'Digits after the point',
  'fieldRule.pattern': 'Pattern',
  'fieldRule.pattern.help': 'A regular expression, found anywhere in the text. Use ^ and $ for the whole text: ^[A-Z]{3}$ is three capital letters.',
  'fieldRule.choices': 'Choices',
  'fieldRule.choices.help': 'One to a line, up to {max}. People can then only pick one of these.',
  'fieldRule.hosts': 'Domains',
  'fieldRule.hosts.help': 'One to a line, up to {max}, such as example.com. Links to other places are refused.',
  'fieldRule.fileKinds': 'Kinds of file',
  'fieldRule.kinds': 'Kinds of content',
  'fieldRule.contentTypeIds': 'Content types',
  'fieldRule.anyHelp': 'Choose none to allow all of them.',
  'fieldRule.hint.min.date': '{value} or later.',
  'fieldRule.hint.max.date': '{value} or earlier.',
  'newType.key': 'Key',
  'newType.key.help': 'Made from the name. Themes and imports use it, and it cannot change later.',
  'newType.why.name': 'To save, give the content type a name.',
  'newType.why.field': 'To save, give field {position} a name.',
  'newType.readOnly': 'Your role lets you write entries but not create content types.',
  'contentType.translations.none': 'Add another language to your store to translate the names of this content type.',
  'contentType.translations.name': 'Name of the content type',
  'contentType.translations.field': 'Field: {name}',
  'readyMade.types': 'Ready-made content types',
  'readyMade.types.lead': 'Added with their fields in one step. You can change them afterwards like your own.',
  'readyMade.fields': 'Ready-made fields',
  'readyMade.fields.lead': 'Added in one step. You can change them afterwards like your own.',
  'readyMade.add': 'Add',
  'readyMade.add.named': 'Add {name}',
  'readyMade.taken': 'You already have “{type}”, and it stays as it is. This one is added as “{free}”.',
  'readyMade.type.recipe': 'Recipe',
  'readyMade.type.project': 'Project',
  'readyMade.type.event': 'Event',
  'readyMade.type.author': 'Author',
  'readyMade.type.faq': 'Question and answer',
  'readyMade.type.testimonial': 'Testimonial',
  'readyMade.field.name': 'Name',
  'readyMade.field.photo': 'Photo',
  'readyMade.field.summary': 'Summary',
  'readyMade.field.prep_minutes': 'Preparation (minutes)',
  'readyMade.field.cook_minutes': 'Cooking (minutes)',
  'readyMade.field.servings': 'Servings',
  'readyMade.field.ingredients': 'Ingredients',
  'readyMade.field.steps': 'Steps',
  'readyMade.field.description': 'Description',
  'readyMade.field.client': 'Client',
  'readyMade.field.completed_on': 'Completed on',
  'readyMade.field.link': 'Link',
  'readyMade.field.starts_at': 'Starts',
  'readyMade.field.ends_at': 'Ends',
  'readyMade.field.location': 'Location',
  'readyMade.field.role': 'Role',
  'readyMade.field.bio': 'Biography',
  'readyMade.field.question': 'Question',
  'readyMade.field.answer': 'Answer',
  'readyMade.field.quote': 'Quote',
  'readyMade.field.rating': 'Rating',
  'readyMade.field.subtitle': 'Subtitle',
  'readyMade.field.reading_time': 'Reading time (minutes)',
  'readyMade.field.sources': 'Sources',
  'hiddenField.back.named': 'Put back: {name}',
  'customField.title': 'Custom fields',
  'customField.lead': 'Fields you add here appear on the form of every post, page or blog.',
  'customField.owner.article': 'Blog posts',
  'customField.owner.page': 'Pages',
  'customField.owner.blog': 'Blogs',
  'customField.fields.article': 'Blog post fields',
  'customField.fields.page': 'Page fields',
  'customField.fields.blog': 'Blog fields',
  'customField.lead.article': 'Every blog post has these fields on its form.',
  'customField.lead.page': 'Every page has these fields on its form.',
  'customField.lead.blog': 'Every blog has these fields on its form.',
  'customField.none': 'No custom fields yet.',
  'customField.addDefinition': 'Add definition',
  'customField.order': 'Move {name}, {position} of {count}. Use the up and down arrow keys.',
  'customField.order.to': 'Moves to place {position}',
  'customField.pin': 'Pin',
  'customField.unpin': 'Unpin',
  'customField.group.pinned': 'Pinned',
  'customField.group.unpinned': 'Not pinned',
  'fieldKind.many': 'How many values',
  'fieldKind.one': 'One value',
  'fieldKind.list': 'List of values',
  'fieldKind.group.text': 'Text',
  'fieldKind.group.number': 'Number',
  'fieldKind.group.date': 'Date and time',
  'fieldKind.group.reference': 'Reference',
  'fieldKind.group.other': 'Other',
  'customField.private': 'Private',
  'customField.name': 'Name',
  'customField.key': 'Namespace and key',
  'customField.key.help': 'What themes call this field. It cannot be changed later.',
  'customField.fixed': 'This cannot be changed after the field is added.',
  'customField.type': 'Type',
  'customField.type.help': 'This cannot be changed later.',
  'customField.contentType': 'Content type',
  'customField.contentType.choose': 'Choose a content type',
  'customField.contentType.none': 'Add a content type first. This field takes its entries from one.',
  'customField.description': 'Description',
  'customField.description.help': 'Shown beside the field, for whoever fills it in.',
  'customField.onStorefront': 'Show on the online store',
  'customField.onStorefront.help': 'Visitors can see the value of this field.',
  'customField.delete': 'Delete field',
  'customField.delete.title': 'Delete “{name}”?',
  'customField.delete.body': 'The field leaves every form and your online store. Its values are kept: adding a field with the same key and the same kind of content brings them back.',
  'customField.delete.choice': 'What to delete',
  'customField.delete.only': 'Delete field only',
  'customField.delete.withValues': 'Delete field and its saved values',
  'customField.contentTypes': 'Content types',
  'customField.unread': 'Your custom fields could not be read',
  'customField.unread.body': 'Nothing was changed. Reload this page to try again.',
  'customField.error.tooLong': 'Use {max} characters or fewer.',
  'customField.error.identifier': 'Use lowercase letters, digits and underscores, and start with a letter: custom.reading_time.',
  'customField.error.type': 'Choose what this field holds.',
  'customField.error.owner': 'Fields can be added to blog posts, pages and blogs.',
  'customField.error.contentType': 'Choose one of your content types.',
  'customField.error.contentTypeUnused': 'Only a field that holds entries has a content type.',
  'customField.error.taken': '“{field}” already exists. Choose another key.',
  'customField.error.tooMany': 'You can add up to {max} fields here. Delete one first.',
  'content.error.fieldContentType':
    'Choose which content type the entries in “{field}” come from.',
  'customField.error.missing': 'This field no longer exists. Somebody may have deleted it.',
  'customField.seen.private': 'Private: only people who work on this store can see this.',
  'customField.unset': 'Not set',
  'customField.yes': 'True',
  'customField.no': 'False',
  'customField.change': 'Change',
  'customField.remove': 'Remove',
  'customField.file.unknown': 'A file that was deleted, or that you cannot see.',
  'customField.entry.noType':
    'Choose this field’s content type first, on the content type’s own page.',
  'customField.entry.nameToCome': 'Chosen earlier. Its name appears once you save.',
  'customField.entry.gone': 'Something that was deleted',
  'customField.entry.up': 'Move {name} up',
  'customField.entry.down': 'Move {name} down',
  'customField.entry.remove': 'Remove {name}',
  'customField.picker.search': 'Search by name',
  'customField.picker.done': 'Done',
  'customField.picker.failed': 'The list could not be read',
  'customField.picker.none': 'This content type has no entries yet.',
  'customField.picker.noMatch': 'Nothing has that name.',
  'customField.picker.add': 'Add an entry',
  'customField.picker.pick': 'Choose',
  'customField.picker.choose': 'Choose {name}',
  'customField.picker.chosen': 'Chosen',
  'customField.kept.title': 'Some fields were left as they are',
  'customField.kept.body': '{fields}: what this version held there was deleted, or you cannot see it.',
  'customField.error.unknown': '“{field}” is not one of your custom fields. Somebody may have deleted it. Reload this page.',
  'customField.error.valueTooLong': '“{field}” can hold up to {max} characters.',
  'customField.error.url': '“{field}” must be a full link, such as https://example.com, mailto:name@example.com or tel:+15550100, or an address in your store, such as /pages/about.',
  'customField.error.list': '“{field}” must be a list.',
  'customField.error.listTooLong': 'A list can hold up to {max} values.',
  'domains.own': 'This store’s own address. It always works and cannot be removed.',
  'domains.own.redirects': 'This store’s own address. It always works, cannot be removed, and now redirects to {host}.',
  'settings.general.readOnly': 'Your seat can see these but not change them.',
  'policy.refund.title': 'Refund policy',
  'policy.refund.purpose': 'When you accept returns, how long a customer has, and who pays the postage.',
  'policy.privacy.title': 'Privacy policy',
  'policy.privacy.purpose': 'What you collect about people, why, and what you do with it.',
  'policy.terms_of_service.title': 'Terms of service',
  'policy.terms_of_service.purpose': 'The agreement a person accepts by using your store.',
  'policy.shipping.title': 'Shipping policy',
  'policy.shipping.purpose': 'Where you ship, how long it takes, and what it costs.',
  'policy.subscription.title': 'Subscription policy',
  'policy.subscription.purpose': 'How a recurring order renews, and how a customer stops one.',
  'policy.contact.title': 'Contact information',
  'policy.contact.purpose': 'How somebody reaches a person at your store.',
  'settings.group.store-defaults': 'Store defaults',
  'settings.group.inventory': 'Inventory',
  'settings.group.request-numbering': 'Request numbering',
  'settings.group.marketing': 'Marketing',
  'settings.field.defaultWeightUnit.label': 'Default weight unit',
  'settings.field.defaultWeightUnit.help': 'Applied to new products that do not specify one.',
  'settings.field.defaultWeightUnit.kg': 'Kilogram (kg)',
  'settings.field.defaultWeightUnit.lb': 'Pound (lb)',
  'settings.field.continueSellingWhenOutOfStock.label': 'Continue selling when out of stock',
  'settings.field.allowNegativeStock.label': 'Allow negative stock',
  'settings.field.allowNegativeStock.help': 'Recording a sale of more than is on hand produces a negative level rather than an error. Negative stock is evidence of an unrecorded movement.',
  'settings.field.requestPrefix.label': 'Request number prefix',
  'settings.field.requestPrefix.help': 'Shown to buyers, e.g. RFQ-1001.',
  'settings.field.quoteValidityDays.label': 'Quote validity (days)',
  'settings.field.quoteValidityDays.help': 'How long a quote stays acceptable. An open-ended quote is a price list.',
  'settings.field.defaultMarketingConsent.label': 'Default email marketing consent',
  'settings.field.defaultMarketingConsent.help': 'Applied to customers created by staff. Storefront sign-ups always ask explicitly.',
  'settings.field.defaultMarketingConsent.unknown': 'Not asked',
  'settings.field.defaultMarketingConsent.pending': 'Pending confirmation',
  'settings.field.requireDoubleOptIn.label': 'Require confirmed opt-in',
  'settings.field.requireDoubleOptIn.help': 'Send a confirmation email before treating a subscription as consent.',
  'settings.group.tax': 'Tax',
  'settings.field.taxMode.label': 'Tax calculation',
  'settings.field.taxMode.help': 'How this store works out tax. Not applicable means you have decided that it owes none.',
  'settings.field.taxMode.none': 'Not applicable: this store owes no tax',
  'settings.field.taxMode.provider': 'Calculated by a tax provider',
  'kit.link.newTab': '(opens in a new tab)',

  // --- permissions, built-in roles and refusals, by the key the API answers with ---
  'permission.store.themes.read': 'View themes',
  'permission.store.themes.manage': 'Manage themes',
  'permission.store.messages.read': 'Read contact messages',
  'permission.store.messages.manage': 'Delete messages and export subscribers',
  'permission.store.preferences.manage': 'Manage online store preferences',
  'permission.store.redirects.manage': 'Manage URL redirects',
  'permission.store.domains.manage': 'Manage domains',
  'permission.store.read': 'Open the store admin',
  'permission.store.settings.read': 'View store settings',
  'permission.store.settings.manage': 'Change store settings',
  'permission.store.activity.read': 'View the activity log',
  'permission.analytics.read': 'View reports and dashboards',
  'permission.store.webhooks.manage': 'Manage webhook endpoints',
  'permission.organization.read': 'View organization',
  'permission.organization.users.read': 'View users',
  'permission.organization.users.manage': 'Manage users',
  'permission.organization.entities.manage': 'Manage business entities',
  'permission.stores.read': 'View stores',
  'permission.stores.create': 'Create stores',
  'permission.organization.manage': 'Manage the organization',
  'permission.organization.roles.manage': 'Manage roles',
  'permission.organization.security.manage':
    'Manage the security policy (not available yet)',
  'permission.stores.close': 'Pause and close stores',
  'permission.stores.transfer': 'Transfer stores',
  'permission.store.staff.manage': 'Manage staff on this store',
  'permission.store.partners.manage': 'Manage partner access',
  'permission.customers.read': 'View customers',
  'permission.customers.manage': 'Manage customers',
  'permission.customers.pii.read': 'View personal details',
  'permission.customers.export': 'Export customers',
  'permission.giftCards.read': 'View gift cards',
  'permission.giftCards.manage': 'Manage gift cards',
  'permission.payments.read': 'View payments',
  'permission.payments.write': 'Manage payments',
  'permission.orders.refund': 'Send money back to a buyer',
  'permission.finance.credits.manage': 'Issue credits and approve refunds',
  'permission.catalog.read': 'View products',
  'permission.catalog.write': 'Manage products',
  'permission.catalog.publish': 'Publish products',
  'permission.discounts.read': 'View discounts',
  'permission.discounts.manage': 'Manage discounts',
  'permission.content.read': 'View content',
  'permission.content.manage': 'Manage content',
  'permission.content.publish': 'Publish content',
  'permission.content.definitions.manage': 'Manage content types',
  'permission.content.entries.read': 'View entries',
  'permission.content.entries.manage': 'Manage entries',
  'permission.content.entries.publish': 'Publish entries',
  'permission.content.types.read': 'View content types',
  'permission.content.types.manage': 'Change content types',
  'permission.checkout.read': 'View checkout',
  'permission.checkout.write': 'Manage checkout',
  'permission.inventory.read': 'View inventory',
  'permission.inventory.adjust': 'Adjust inventory',
  'permission.inventory.manage': 'Manage inventory',
  'permission.delivery.read': 'View delivery',
  'permission.delivery.write': 'Manage delivery',
  'permission.files.read': 'View files',
  'permission.files.write': 'Manage files',
  'permission.orders.read': 'View requests',
  'permission.orders.manage': 'Manage requests',
  'permission.orders.quote': 'Send quotes',
  'permission.orders.edit': 'Edit a placed request',
  'permission.orders.cancel': 'Cancel a request',
  'permission.orders.fulfill': 'Fulfil a request',
  'permission.store.apps.manage': 'Install and remove apps',
  'permission.apps.read': 'View installed apps',
  'permission.apps.manage': 'Add, configure and remove apps',
  'permission.store.billing.approve': 'Approve app charges',
  'permission.store.billing.read': 'View app charges',
  'role.system.organization-owner.help': 'Created with the organization, for whoever created it.',
  'role.system.store-administrator.help': 'Created with the store, for whoever created it.',
  'role.system.organization-owner': 'Organization owner',
  'role.system.store-administrator':
    'Store administrator (built in)',
  'role.system.staff': 'Staff',
  'organization.roles.hidden.one': 'This role also has 1 permission for a feature that is switched off. It is kept when you save.',
  'organization.roles.hidden.many': 'This role also has {count} permissions for features that are switched off. They are kept when you save.',
  'organization.roles.error.nameRequired': 'Give the role a name people will recognise.',
  'organization.roles.error.nameTooLong': 'That name is too long. Use 255 characters or fewer.',
  'organization.roles.error.nameTaken': 'A role with that name already exists in this organization.',
  'organization.roles.error.gone': 'That role is no longer here. Reload the page.',
  'organization.roles.error.builtIn': 'Built-in roles cannot be edited or deleted.',
  'organization.roles.error.inUse': 'People still hold this role ({count}). Give them another one first.',
  'organization.roles.error.empty': 'Choose at least one thing this role can do.',
  'organization.roles.error.cannotGrant': 'That includes something this organization cannot grant. Reload the page.',
  'organization.roles.error.notYoursEverywhere': 'You do not have “{permission}” in every store, and this role can be given in all of them. So you cannot add it.',
  'organization.roles.error.notManager': 'Only somebody who manages the whole organization can change its roles.',
  'organization.roles.error.notYours': 'You do not have “{permission}” yourself, so you cannot give it to somebody else.',
  'partnerAccess.status.active': 'Active',
  'partnerAccess.status.revoked': 'Removed',
  'domains.error.empty': 'Enter a domain.',
  'domains.error.too-long': 'A domain cannot be longer than 253 characters.',
  'domains.error.not-a-hostname': 'That does not look like a domain.',
  'domains.error.single-label': 'Enter a full domain, like shop.example.com.',
  'domains.error.ip-address': 'Enter a domain name rather than an IP address.',
  'domains.error.reserved': 'That domain is reserved and cannot be connected.',
  'domains.error.platform-owned': 'That domain belongs to the platform and cannot be connected.',
  'domains.error.elsewhere': 'That domain is already connected and verified elsewhere.',
  'domains.error.here': 'That domain is already connected to this store.',
  'domains.error.notSetUp': 'Connecting a domain is not set up on this platform yet. Ask the people who run it.',
  'domains.error.gone': 'That domain is no longer connected to this store. Reload the page.',
  'domains.error.notVerified': 'A domain must be verified before it can be the primary one.',
  'domains.check.unreadable': 'We could not read this domain’s DNS yet. New records can take a while to appear.',
  'domains.check.ownership': 'Add a TXT record at {name} with the value shown here, then check again.',
  'domains.check.traffic': 'Ownership confirmed. Traffic is not reaching us yet: point {name} at {value} with a record of type {type}.',
  'domains.check.connected': 'This domain is connected.',
  'content.error.titleRequired': 'Enter a title.',
  'content.error.nameRequired': 'Enter a name.',
  'content.error.handleRequired': 'Enter a handle.',
  'content.error.handleReserved': 'The online store already uses “{handle}”. Choose another handle.',
  'content.error.alreadyVisible': 'This page is already visible, so there is nothing left to schedule.',
  'content.error.pastDate': 'That moment has already passed. Pick a future one, or make the page visible now.',
  'content.error.noComments': 'Choose at least one comment.',
  'content.error.typeKey': 'The type can hold lowercase letters, digits and underscores, and starts with a letter.',
  'content.error.typeTaken': 'This store already has a content type called “{type}”.',
  'content.error.noFields': 'Add at least one field.',
  'content.error.fieldKey': 'The field key “{key}” can hold lowercase letters, digits and underscores, and starts with a letter.',
  'content.error.fieldRepeated': 'Two fields have the key “{key}”. Change one of them.',
  'content.error.displayName': 'Choose one of this type’s own fields as the name of its entries.',
  'content.error.setting': '“{setting}” cannot be saved with that value.',
  'content.error.settingField': 'Choose one of this type’s own fields of the right kind instead of “{key}”.',
  'content.error.typeAddress': 'The address can hold lowercase letters, digits and single hyphens, up to {max} characters, or about a third of that in scripts such as Japanese.',
  'content.error.typeAddressMissing': 'Entries with pages need an address. Fill it in, or turn pages off.',
  'content.error.pageAddressTaken': 'The address “{address}” is already used by the content type “{name}”. Choose another one.',
  'content.error.noEntryPages': 'Entries of “{type}” have no page to preview. Turn on pages for this content type first.',
  'content.error.entryHandle': 'The address of an entry needs at least one letter or digit.',
  'content.error.typeAddressTaken': 'The address “{address}” is already used by “{name}”. Choose another one.',
  'content.error.typeLimit': 'A store can have {max} content types. Delete one you no longer use.',
  'content.error.fieldLimit': 'A content type can have {max} fields.',
  'content.error.typeInUse': 'This type now has {count} entries. Reload the page to see them before you delete it.',
  'content.error.fieldTypeInUse': 'The kind of “{field}” cannot change: this type still has entries ({count}).',
  'content.error.fieldValuesDoNotFit': 'Nothing was changed. Entries with a value in “{field}” that does not fit the new kind: {count}.',
  'content.error.fieldRequiredLate': '“{field}” cannot be required yet: entries exist without it ({count}). Add it as optional, fill it in, then require it.',
  'content.error.valueRequired': 'Fill in “{field}”.',
  'content.error.wholeNumber': '“{field}” must be a whole number.',
  'content.error.number': '“{field}” must be a number.',
  'content.error.yesNo': '“{field}” must be yes or no.',
  'content.error.date': '“{field}” must be a valid date.',
  'content.error.url': '“{field}” must be a full web address, starting with https://.',
  'content.error.text': '“{field}” must be text.',
  'content.error.oneLine': '“{field}” must fit on one line.',
  'store.error.nameRequired': 'A store needs a name. Staff and customers see it.',
  'store.error.nameTooLong': 'That name is too long. Use 255 characters or fewer.',
  'store.error.email': '“{value}” is not an email address. Customers reply to this one.',
  'store.error.timeZone': 'Choose a time zone from the list.',
  'store.error.language': 'Choose languages from the list.',
  'store.error.currency': 'Choose a currency from the list.',
  'store.error.country': 'Choose the country this address is in.',
  'identity.error.email': 'Enter a valid email address.',
  'identity.error.emailTaken': 'That email already has an account. Log in instead.',
  'identity.error.password': 'Use at least {min} characters, without a common password or your email address.',
  'identity.error.handle': 'A store address holds 3 to 63 lowercase letters, digits and hyphens, and does not start or end with a hyphen.',
  'identity.error.handleTaken': 'That store address is not available. Try another.',
  'identity.error.noSuchStore': 'No store found at that address. Check it with the merchant and try again.',
  'identity.error.storeAddress': 'Enter the store address the merchant gave you.',
  'identity.error.companyName': 'Give the company a name. It appears on invoices.',
  'identity.error.companyNameTooLong': 'That company name is too long. Shorten it and try again.',
  'identity.error.companyCountry': 'Choose the country the company is registered in.',
  'identity.error.value': 'That value is not accepted. Check it and try again.',
  'error.code.notFound': 'That is no longer here. Reload the page.',
  'error.code.conflict': 'This clashes with something that exists or has just changed. Reload the page and try again.',
  'error.code.unauthenticated': 'You are signed out. Log in and try again.',
  'error.code.forbidden': 'You are not allowed to do that.',
  'error.code.internal': 'Something went wrong on our side. Try again in a moment.',

  // --- refusals of the blog-only screens, and disconnecting a domain ---
  'seo.error.title': 'That search title is too long. Use {max} characters or fewer.',
  'seo.error.description': 'That search description is too long. Use {max} characters or fewer.',
  'seo.error.unknownField': 'A search listing has no field “{field}”.',
  'seo.error.canonical': 'A canonical address must be complete, starting with https:// or http://.',
  'security.error.alreadyOn': 'Two-step authentication is already on.',
  'security.error.notOn': 'Two-step authentication is not on.',
  'security.error.setupExpired': 'That setup expired. Start again.',
  'security.error.code': 'That code is not right. Check your authenticator app and try again.',
  'security.error.password': 'That password is not right.',
  'security.error.noPassword': 'This account has no password yet. Ask for a link to set one.',
  'security.error.deviceGone': 'That device is not signed in any more.',
  'security.error.thisDevice': 'This is the device you are using. Log out instead.',
  'auth.error.noStoreAccess': 'You no longer have access to that store.',
  'error.listQuery': 'This list cannot be sorted or filtered by “{field}”. Clear the filters and try again.',
  'content.error.noAddress': 'This store has no online store address yet, so there is nothing to preview.',
  'files.error.none': 'Choose at least one file.',
  'files.error.unreadable': 'That file could not be read.',
  'themes.error.noRollback': 'This theme has only been published once, so there is no earlier version to go back to.',
  'themes.error.restore': 'That earlier version can no longer be restored.',
  'themes.error.templateName': 'Give the template a name with letters or numbers.',
  'themes.error.templateBase': 'A template can only be based on one of the same kind.',
  'themes.error.templateIsCode': 'That template is code. Edit it as a file of the theme.',
  'themes.error.setting.yesNo': '“{setting}” takes yes or no.',
  'themes.error.setting.number': '“{setting}” takes a number.',
  'themes.error.setting.range': '“{setting}” must be between {min} and {max}.',
  'themes.error.setting.step': '“{setting}” moves in steps of {step}.',
  'themes.error.setting.option': 'Choose one of the options of “{setting}”.',
  'themes.error.setting.url': '“{setting}” takes a web address, an email or a phone link.',
  'themes.error.setting.color': '“{setting}” takes a color.',
  'themes.error.setting.list': '“{setting}” takes a list.',
  'themes.error.setting.listMax': '“{setting}” takes {max} items at most.',
  'error.csvColumns': 'The first row of that file names far more columns than its rows have.',
  'themes.error.busy': 'The theme could not be checked just now. Try again in a moment.',
  'themes.error.install.none': 'Choose a theme’s ZIP file.',
  'themes.error.install.too-large': 'This theme is too large once unpacked. It may hold 100 MB and 5,000 files, none over 20 MB. Make its images smaller, then retry.',
  'themes.error.install.unreadable': 'That ZIP file could not be opened. Download it again, then retry.',
  'themes.error.install.not-a-theme': 'That file is not a theme that works here (problems: {count}).',
  'themes.error.install.will-not-run': 'This theme would not work properly here, so it was not added (problems: {count}).',
  'domains.disconnect.title': 'Disconnect {host}?',
  'domains.disconnect.primary': 'Visitors who use this address will no longer reach your store. Your store will be found at {address}.',
  'domains.disconnect.verified': 'Visitors who use this address will no longer reach your store. Its other addresses keep working.',
  'domains.disconnect.pending': 'This address does not lead to your store yet, so nothing changes for visitors.',
  'domains.disconnect.again': 'To connect it again, you will have to add a new DNS record.',

  // Lists by field, and changing many records at once.
  'content.error.valueTaken': '“{field}” must be different everywhere, and “{name}” already has this value.',
  'content.error.listBuilding': 'This list is still being prepared ({done} of {total}). Try again in a moment.',
  'content.error.bulkField': 'Choose which field to change.',
  'content.error.bulkAction': 'That cannot be done to a selection.',
  'content.error.gone': 'It no longer exists.',
  'content.error.changedSince': 'Somebody changed it after this list was opened. Look at it again first.',
  'fieldList.filter': 'Filter by field',
  'fieldList.apply': 'Filter',
  'fieldList.field': 'Field',
  'fieldList.condition': 'Condition',
  'fieldList.condition.is': 'Is',
  'fieldList.condition.isNot': 'Is not',
  'fieldList.condition.from': 'Is at least',
  'fieldList.condition.to': 'Is at most',
  'fieldList.condition.between': 'Is between',
  'fieldList.condition.any': 'Has a value',
  'fieldList.condition.none': 'Is empty',
  'fieldList.value': 'Value',
  'fieldList.from': 'From',
  'fieldList.to': 'To',
  'fieldList.choose': 'Choose',
  'fieldList.chip.is': '{field}: {value}',
  'fieldList.chip.isNot': '{field} is not {value}',
  'fieldList.chip.from': '{field}: from {value}',
  'fieldList.chip.to': '{field}: up to {value}',
  'fieldList.chip.any': '{field} has a value',
  'fieldList.chip.none': '{field} is empty',
  'fieldList.building': 'Filters by field are being prepared.',
  'fieldList.building.progress': 'Filters by field are being prepared: {done} of {total}.',
  'fieldList.repeated': 'Items sharing a value that should be unique: {count}. Each must be given its own value when that field is next changed.',
  'fieldList.column.published': 'Published',
  'fieldList.entry': 'entry',
  'fieldList.entries': 'entries',
  'fieldList.type': 'Edit content type',
  'fieldList.open': 'See all entries',
  'bulkEdit.set': 'Change a field',
  'bulkEdit.set.title': 'Change a field on the selected items ({count})',
  'bulkEdit.set.clear': 'Empty this field',
  'bulkEdit.set.help': 'Every selected item gets this value. With no value, the field is emptied.',

  // Entries of content types: their editor.
  'entryEditor.handle.help': 'Themes find this entry by its handle.',
  'entryEditor.copy': 'Copy of {name}',
  'entryEditor.versions.note': 'Restoring brings back the fields only. The entry keeps its web address, its status, its date and its template. The version you leave is kept, so you can go back again.',
  'entryEditor.translations.none':
    'This store publishes in {language} only. Add another language in Settings to translate this entry.',
  'entryEditor.keepAsDraft': 'Save my text as a new draft',
  'entryEditor.hide.title': 'Set this entry as draft?',
  'entryEditor.hide.action': 'Set as draft and save',

  // --- why a password is refused ---
  'password.error.tooShort': 'Your password must be at least {min} characters.',
  'password.error.tooLong': 'Your password can be {max} characters at most.',
  'password.error.common':
    'That is one of the most used passwords, so it is the first one tried. Choose another: a few words together work well.',
  'password.error.email': 'Your password cannot contain your email address.',

  // --- partner screens ---
  'partner.list.person': 'person',
  'partner.list.person.plural': 'people',
  'partner.list.partner': 'partner',
  'partner.list.partner.plural': 'partners',
  'partner.list.store': 'store',
  'partner.list.store.plural': 'stores',
  'partner.settings.organization': 'Organization',
  'partner.settings.seat': 'Your role here: {role}',
  'partner.settings.people': 'People',
  'partner.settings.team': 'See who works here and what they can open',
  'partner.settings.ownerOnly': 'Only an owner can change who works here.',
  'partner.settings.api': 'API access',
  'partner.settings.api.body':
    'API access for partners is not available yet. It will appear here when it is.',
  'partner.picker.none': 'You do not work at a partner yet',
  'partner.picker.none.body':
    'A partner account is for building or running stores that belong to somebody else. You do not need one to run your own store.',
  'partner.picker.create': 'Create a partner account',
  'partner.picker.role.owner': 'You own this account',
  'partner.picker.role.admin': 'You are an administrator',
  'partner.picker.role.member': 'You are a member',
  'partnerStores.gone': 'This store no longer exists',
  'partnerStores.status.pending': 'Waiting for the owner',
  'partnerStores.status.active': 'Active',
  'partnerStores.status.revoked': 'Removed',
  'partnerStores.reach.none': 'Nothing yet',
  'partnerStores.reach.removed': 'Access removed',
  'partnerStores.reach.full': 'Everything in the store',
  'partnerStores.reach.one': '1 permission',
  'partnerStores.reach.many': '{count} permissions',
  'developer.stores.empty.dev': 'Create one to build and test in.',
  'partner.search.help':
    'Type at least {min} characters. This looks through the stores you work on, the apps you publish and the catalogs you offer.',
  'partner.search.none': 'Nothing matches “{term}”',
  'partner.search.none.body':
    'This searches the names and addresses of your stores, apps and catalogs, not what is in them.',
  'partner.search.kind.store': 'Store',
  'partner.search.kind.app': 'App',
  'partner.search.kind.catalog': 'Catalog',
  'partner.search.start': 'Type to search',
  'partner.search.more': 'Keep typing',
  'partnerApps.secret.body':
    'This is the only time it is shown. If you lose it, register the app again.',
  'partnerApps.asksNothing': 'Asks for nothing',
  'partner.leads.empty': 'No leads yet',
  'partner.leads.empty.body':
    'A lead is a merchant you have introduced to the platform. None has been recorded for this organization.',
  'partner.leads.empty.detail': 'Leads cannot be submitted here yet.',
  'partner.leads.kinds': 'Kinds of lead that count',
  'partner.leads.kinds.body': 'Each kind is paid differently.',
  'partner.leads.kind.plus': 'Enterprise plan',
  'partner.leads.kind.pos': 'Point of sale',
  'partner.leads.kind.b2b': 'B2B / wholesale',
  'themes.partner.empty.detail':
    'This page is for the themes you sell. A merchant’s own theme is managed in that store, under Online store.',

  // What a button in a list of people says to somebody who cannot see its row.
  'staff.actionFor': '{action}: {name}',

  // A field that published content fills, for somebody who may not publish.
  'customField.held.shown':
    'Published or scheduled content holds a value in this field. Hiding the field, changing its choices and deleting it are for somebody who may publish. You can still change the rest.',
  'customField.held.private':
    'Published or scheduled content holds a value in this field, so showing it on the online store is for somebody who may publish. You can still change the rest.',
  'customField.held.back':
    'A deleted field with this key still holds values in published or scheduled content. Adding it again would show them at once, so only somebody who may publish can do that.',
  'hiddenField.held': 'Published or scheduled content is among it, so only somebody who may publish can erase the values.',
  'erasedField.title': 'Values erased for good',
  'erasedField.one': '{name}: 1 record',
  'erasedField.many': '{name}: {count} records',
  'erasedField.by': '{when} by {who}',
  'erasedField.nobody': 'somebody who is no longer here',

  // A mailed link that is the first proof of an address (domain/address-proof).
  'auth.startsAfresh.title': 'Why you choose a new password',
  'auth.startsAfresh.why':
    'Somebody signed up with this email address before and never confirmed it. The account is empty. Choose your own password: the old one stops working.',
  'auth.confirm.password': 'Enter the password you chose when you signed up. It shows that the account is yours.',
  'auth.confirm.wrongPassword': 'That is not the password of this account.',
  'auth.confirm.notYou':
    'You did not sign up? Then somebody else used your email address. Do not confirm it. To use the address yourself, set your own password: theirs stops working.',
  'auth.confirm.takeBack': 'Set my own password',
  'auth.choice.title': 'This account already has something in it',
  'auth.choice.why':
    'Somebody signed up with this email address and never confirmed it. That may have been you, or somebody who used your address. This is what is there:',
  'auth.choice.made': 'Made on {date}',
  'auth.choice.people.none': 'Nobody else has access',
  'auth.choice.people.one': '1 other person has access',
  'auth.choice.people.many': '{count} other people have access',
  'auth.choice.question': 'Did you make this?',
  'auth.choice.keep': 'This is mine, keep it',
  'auth.choice.keep.help':
    'You go on with this account and your new password. Every device is signed out and two-step codes are turned off, so set them up again. Other people, partners and apps are paused until you have looked at them on the next page. Invitations nobody has accepted yet are withdrawn.',
  'auth.choice.fresh': 'I did not make this, start fresh',
  'auth.choice.fresh.help':
    'You get a new, empty account with this email address. Everything listed above stays behind, with all its posts, pages and pictures. You cannot open it or get it back afterwards.',
  'auth.choice.needed': 'Choose first: keep what is in this account, or start fresh.',
  'auth.choice.answered':
    'This question was already answered, perhaps in another tab. Go on with what the page shows now.',

  // What a kept account still has to look through (domain/address-proof).
  'access.review.title': 'Who else has access',
  'access.review.intro':
    'You kept an account whose email address had never been confirmed. To make sure nobody else gets in, everybody and everything below is paused. Let back in what you know, and remove what you do not.',
  'access.review.allowAll': 'I know them all, let them back in',
  'access.review.allow': 'Let back in',
  'access.review.remove': 'Remove access',
  'access.review.kind.person': 'People',
  'access.review.kind.partner': 'Partners',
  'access.review.kind.app': 'Apps',
  'access.review.kind.address': 'Addresses your store sends events to',
  'access.review.remove.title': 'Remove access: {name}',
  'access.review.remove.person':
    'They can no longer open your stores. You can invite them again later.',
  'access.review.partnerNotOffered':
    'Partners cannot open a client’s store in this release. “Let back in” only keeps your earlier approval on record, and nothing opens.',
  'access.review.remove.partner':
    'Your earlier approval ends. Partners cannot open a client’s store in this release anyway.',
  'access.review.remove.app': 'The app is uninstalled from your store and its access ends.',
  'access.review.remove.address': 'Your store no longer sends anything there.',
  'access.review.done': 'Nothing is waiting for you here.',
  'access.review.also':
    'If somebody else may have worked in this account, also look at your store’s contact email, domains and theme.',
  'access.review.gone': 'That was already decided.',
  'access.review.notice': 'Some access to your stores is paused',
  'access.review.notice.body':
    'People and apps cannot get in until you have looked at them.',
  'access.review.open': 'Look at who has access',
  'partnerAccess.status.paused': 'Paused',
  'partnerStores.status.paused': 'Paused by the owner',
  'auth.kept.title': 'You kept your account',
  'auth.kept.body':
    'Others had access to it and are waiting. Sign in with your new password to see who they are and let them back in.',
  'auth.kept.go': 'Sign in and look',
  'access.paused.title': 'Your access is paused',
  'access.paused.ask': 'You cannot open {stores} at the moment. {email} can let you back in.',
  'access.paused.owner': 'You cannot open {stores} at the moment. Its owner can let you back in.',

  // The partner dashboard, the Dev dashboard and the organization.
  'nav.partner.organization': 'Organization',
  'nav.partner.devDashboard': 'Dev dashboard',
  'nav.partner.leads': 'Leads',
  'nav.developer.organizationSettings': 'Organization settings',
  'nav.developer.app.overview': 'Overview',
  'chrome.navDeveloper': 'Dev dashboard',
  'chrome.navOrganization': 'Organization',
  'partner.list.app': 'app',
  'partner.list.app.plural': 'apps',
  'partner.overview.tools.title': 'Build on the Dev dashboard',
  'partner.overview.tools.body': 'Your stores and what you make for merchants are managed there:',
  'partner.overview.tool.stores': 'Manage stores',
  'partner.overview.tool.apps': 'Manage apps',
  'partner.overview.tool.settings': 'Organization settings',
  'partner.overview.business': 'Business overview',
  'partner.overview.leads': 'Recent leads',
  'partner.leads.submitted': 'Submitted leads',
  'partnerStores.create': 'Create store',
  'partnerStores.search': 'Search stores',
  'partnerStores.column.type': 'Type',
  'partnerStores.type.dev': 'Development',
  'partnerStores.type.client': 'Client',
  'partnerStores.open.named': 'Open {name}',
  'partnerApps.create': 'Create app',
  'partnerApps.search': 'Search apps',
  'partnerApps.column.status': 'Status',
  'partnerApps.column.asks': 'Asks for',
  'developer.search.none': 'Nothing found',
  'developer.search.none.body': 'Try another word.',
  'developer.app.back': 'All apps',
  'app.credentials.title': 'Credentials',
  'app.credentials.id': 'Client ID',
  'app.credentials.copy': 'Copy the client ID',
  'app.credentials.copied': 'Client ID copied',
  'app.credentials.secret': 'The client secret was shown once, when the app was created.',
  'app.versions.live': 'Everyone installing this app now gets {name}. Merchants on an older version stay there until a wider release asks them again.',
  'app.versions.none': 'Merchants install against the permissions the app was registered with. Release a version to pin what they agree to.',
  'app.versions.draft': 'Draft',
  'app.versions.scopes': 'API access',
  'app.versions.scopes.count': '{chosen} of {all}',
  'app.versions.scopes.none': 'Asks for nothing',
  'app.versions.release': 'Release this version',
  'app.versions.start': 'Start a new version',
  'app.versions.start.from': 'It begins as a copy of {name}, so you only change what moved.',
  'app.versions.start.first': 'It begins with the settings the app was registered with, so you only change what moved.',
  'app.versions.create': 'Create draft',
  'app.versions.released': 'Released',
  'app.versions.released.none': 'No version released yet',
  'app.versions.current': 'Current',
  'organization.rename': 'Rename',
  'organization.entities.new': 'Entity',
  'organization.entities.none': 'No business entities yet',
  'organization.entities.active': 'Active',
  'organization.column.entity': 'Entity',
  'organization.column.store': 'Store',
  'organization.column.status': 'Status',
  'organization.column.type': 'Type',
  'organization.list.entity': 'business entity',
  'organization.list.entity.plural': 'business entities',
  'organization.stores.create': 'Create store',
  'catalogs.create': 'Create catalog',
  'catalogs.none': 'No catalogs yet',
  'catalogs.none.body': 'A catalog is a set of products you put together once and offer to as many merchants as you like.',
  'catalogs.none.status': 'No catalogs in this state',
  'catalogs.none.status.body': 'The other tabs may have what you are looking for.',
  'catalogs.list.one': 'catalog',
  'catalogs.list.many': 'catalogs',
};
