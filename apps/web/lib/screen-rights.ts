/**
 * Web · lib/screen-rights.ts
 * Who may open which admin screen. One table, for every screen there is.
 *
 * `adminScreen` reads it before a page asks for anything. A page that is not in
 * here cannot be written: its address is the type of the wrapper's first
 * argument, and `screen-gate.test.mjs` refuses a page without the wrapper. A
 * module that declares a screen declares its right too, and the test compares.
 *
 * This decides what is DRAWN. What may be read or changed is judged by the API
 * for every request, whatever this table says.
 * Layer: web/lib (pure data).
 */

/** Judged where only the answer is known, with the reason beside the entry. */
export type ScreenRule =
  /** The one right that opens it. */
  | { readonly right: string }
  /** Everybody who is in this store. */
  | 'member'
  /** Everybody who holds any right over the platform. */
  | 'operator'
  /** Everybody who is signed in; it shows only what is their own. */
  | 'person'
  /** The rights in the session are those of a store. The API judges these by the organization in the address. */
  | 'organization';

const right = (key: string): ScreenRule => ({ right: key });

export const SCREENS = {
  // A store.
  '/store/:handle': 'member',
  // Finds only the kinds of thing this person may read.
  '/store/:handle/search': 'member',
  // An address nobody has built says so.
  '/store/:handle/*section': 'member',
  // Every section has a right of its own, in SETTINGS_NAV; the page applies them.
  '/store/:handle/settings/*section': 'member',
  '/store/:handle/settings/custom_data/metaobjects/create': right('content.types.manage'),
  // Everybody who reads the entries may see what their type is made of.
  '/store/:handle/settings/custom_data/metaobjects/:type': right('content.read'),
  // Says who may install, with the name of the app.
  '/store/:handle/oauth/authorize': 'member',
  '/store/:handle/analytics': right('analytics.read'),
  // Each card is left out for somebody who may not read what it counts.
  '/store/:handle/growth': 'member',

  '/store/:handle/pages': right('content.read'),
  '/store/:handle/pages/new': right('content.manage'),
  '/store/:handle/pages/:id': right('content.read'),
  '/store/:handle/pages/:id/preview': right('content.read'),
  '/store/:handle/content/articles': right('content.read'),
  '/store/:handle/content/articles/new': right('content.manage'),
  '/store/:handle/content/articles/:id': right('content.read'),
  '/store/:handle/content/articles/:id/preview': right('content.read'),
  '/store/:handle/content/blogs': right('content.read'),
  '/store/:handle/content/blogs/new': right('content.publish'),
  '/store/:handle/content/blogs/:id': right('content.read'),
  '/store/:handle/content/comments': right('content.read'),
  '/store/:handle/content/comments/:id': right('content.read'),
  '/store/:handle/content/files': right('files.read'),
  '/store/:handle/content/files/:id/edit': right('files.read'),
  '/store/:handle/content/menus': right('content.read'),
  '/store/:handle/content/menus/new': right('content.publish'),
  '/store/:handle/content/menus/:id': right('content.read'),
  '/store/:handle/content/metaobjects': right('content.read'),
  '/store/:handle/content/metaobjects/entries/:type': right('content.read'),
  '/store/:handle/content/metaobjects/entries/:type/import': right('content.manage'),
  '/store/:handle/content/metaobjects/entries/:type/new': right('content.manage'),
  '/store/:handle/content/metaobjects/entries/:type/:id': right('content.read'),
  '/store/:handle/content/metaobjects/entries/:type/:id/preview': right('content.read'),

  '/store/:handle/themes': right('store.themes.read'),
  '/store/:handle/themes/:id/editor': right('store.themes.read'),
  '/store/:handle/online_store/preferences': right('store.preferences.manage'),
  '/store/:handle/redirects': right('store.redirects.manage'),
  '/store/:handle/email_templates/:name/edit': right('store.settings.read'),
  '/store/:handle/messages': right('store.messages.read'),
  '/store/:handle/messages/:id': right('store.messages.read'),

  '/store/:handle/products': right('catalog.read'),
  '/store/:handle/products/new': right('catalog.write'),
  '/store/:handle/products/import': right('catalog.write'),
  '/store/:handle/products/partner-catalogs': right('catalog.read'),
  '/store/:handle/products/inventory': right('inventory.read'),
  '/store/:handle/products/:id': right('catalog.read'),
  '/store/:handle/collections': right('catalog.read'),
  '/store/:handle/collections/new': right('catalog.write'),
  '/store/:handle/collections/:id': right('catalog.read'),
  '/store/:handle/purchase_orders': right('inventory.read'),
  '/store/:handle/purchase_orders/new': right('inventory.manage'),
  '/store/:handle/purchase_orders/:id': right('inventory.read'),
  '/store/:handle/transfers': right('inventory.read'),
  '/store/:handle/transfers/new': right('inventory.manage'),
  '/store/:handle/transfers/:id': right('inventory.read'),
  '/store/:handle/customers': right('customers.read'),
  '/store/:handle/customers/new': right('customers.manage'),
  '/store/:handle/customers/:id': right('customers.read'),
  '/store/:handle/customers/segments': right('customers.read'),
  '/store/:handle/customers/segments/new': right('customers.manage'),
  '/store/:handle/customers/segments/:id': right('customers.read'),
  '/store/:handle/companies': right('customers.read'),
  '/store/:handle/companies/new': right('customers.manage'),
  '/store/:handle/companies/:id': right('customers.read'),
  '/store/:handle/orders': right('orders.read'),
  '/store/:handle/orders/:id': right('orders.read'),
  '/store/:handle/requests': right('orders.read'),
  '/store/:handle/requests/new': right('orders.manage'),
  '/store/:handle/requests/:id': right('orders.read'),
  '/store/:handle/discounts': right('discounts.read'),
  '/store/:handle/gift_cards': right('giftCards.read'),

  // The operator.
  '/platform': 'operator',
  '/platform/search': 'operator',
  '/platform/explorer': 'operator',
  '/platform/modules': right('platform.modules.manage'),
  '/platform/modules/:moduleId': right('platform.modules.manage'),
  '/platform/stores': right('platform.stores.read'),
  '/platform/stores/:id': right('platform.stores.read'),
  '/platform/users': right('platform.users.read'),
  '/platform/apps': right('platform.apps.suspend'),
  '/platform/reviews': right('platform.apps.review'),
  '/platform/partner-leads': right('platform.leads.manage'),

  // The person.
  '/account': 'person',
  '/account/access': 'person',
  '/account/security': 'person',
  '/store-create': 'person',
  '/partners': 'person',
  '/partners/signup': 'person',
  '/partners/signup/create-organization': 'person',

  // An organization, a partner or a developer.
  '/store-create/organization/:orgId': 'organization',
  '/organization/:orgId/settings/network-policies/*policy': 'organization',
  '/organization/:orgId/settings/organization-account/security/*part': 'organization',
  '/organization/:orgId/settings/organization-details': 'organization',
  '/organization/:orgId/settings/partner-program': 'organization',
  '/partners/:partnerId': 'organization',
  '/partners/:partnerId/ads': 'organization',
  '/partners/:partnerId/ads/:campaignId': 'organization',
  '/partners/:partnerId/apps/:appId/distribution': 'organization',
  '/partners/:partnerId/apps/:appId/edit/embedded_app/navigation': 'organization',
  '/partners/:partnerId/apps/:appId/history': 'organization',
  '/partners/:partnerId/apps/:appId/overview': 'organization',
  '/partners/:partnerId/notifications': 'organization',
  '/partners/:partnerId/partner_leads': 'organization',
  '/partners/:partnerId/partner_leads/:kind': 'organization',
  '/partners/:partnerId/payouts': 'organization',
  '/partners/:partnerId/referral_history': 'organization',
  '/partners/:partnerId/search': 'organization',
  '/partners/:partnerId/settings': 'organization',
  '/partners/:partnerId/team': 'organization',
  '/partners/:partnerId/themes': 'organization',
  '/dashboard/:orgId': 'organization',
  '/dashboard/:orgId/apps': 'organization',
  '/dashboard/:orgId/apps/:appId': 'organization',
  '/dashboard/:orgId/apps/:appId/distribution': 'organization',
  '/dashboard/:orgId/apps/:appId/logs': 'organization',
  '/dashboard/:orgId/apps/:appId/monitoring/api_health': 'organization',
  '/dashboard/:orgId/apps/:appId/monitoring/function': 'organization',
  '/dashboard/:orgId/apps/:appId/monitoring/webhooks': 'organization',
  '/dashboard/:orgId/apps/:appId/settings': 'organization',
  '/dashboard/:orgId/apps/:appId/versions': 'organization',
  '/dashboard/:orgId/apps/:appId/versions/:versionId': 'organization',
  '/dashboard/:orgId/apps/:appId/versions/new': 'organization',
  '/dashboard/:orgId/catalogs': 'organization',
  '/dashboard/:orgId/catalogs/:id': 'organization',
  '/dashboard/:orgId/catalogs/new': 'organization',
  '/dashboard/:orgId/stores': 'organization',
  '/dashboard/:orgId/stores/:storeId': 'organization',
  '/dashboard/:orgId/stores/collaborations/new': 'organization',
} as const satisfies Record<string, ScreenRule>;

export type ScreenAddress = keyof typeof SCREENS;
