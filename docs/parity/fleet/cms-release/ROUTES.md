# Addresses and redirects

Compared on 2026-12-25 with the signed-in reference (a private capture; this file holds patterns only, no names or ids).
The reference has five hosts, we have one while developing, so what is compared is the path after the host. There the partner
area has no `/partners` in front, because it has a host of its own (`PLAN/01`, ADR 0005).

`{store}` is a handle, `{org}` an organization, `{id}` a record, `{type}` the key of a content type.
**same**: same address. **different**: we have the screen, elsewhere. **missing**: we have no such screen.
**module off**: the address is the same and the module is off in the first release, which the page says.
A missing address is not found; under a module that is off, the page says instead that the module is off.
“In the page” means that the browser changes the address without a redirect from the server.


## Sign-in and the way into a store

| Reference | Ours | Reached from | Its redirects | Our redirects | Result |
|---|---|---|---|---|---|
| `/login?login_hint=…&returnPath=…` | `/lookup` | Every link from the partner and developer areas to the organization | to the account host, asks for the address there | 307 `/login` → `/lookup`, query kept | different: the step has an address of its own on this host |
| `/` (list of stores) | `/` | After sign-in | not recorded | 307 with one store → `/enter/{store}` → `/store/{store}`; the list with two | same |
| `/store/{store}` (signed out) | `/store/{store}` | Any link | to sign-in, comes back to the address | 307 → `/lookup?returnPath=…`, comes back to the whole address | same |
| `/store/{store}` (not a member) | `/store/{store}` | A link from somebody else | not recorded | 307 → `/?returnPath=…`, which says the store is not theirs | not recorded |
| `/dashboard/{org}/stores/{id}/login` | `/dashboard/{org}/stores/{id}/login` | Developer, Stores: the store’s name | 302 → `/store/{store}` | 307 → `/store/{store}` | same |
| `/store-create/organization/{org}` | `/store-create/organization/{org}` | List of stores; Partner, Create a client transfer store | from `/partners/{org}/stores/new`: 302 | 308 `/create-store` → `/store-create`, for somebody without an organization | same |
| `/partners/{org}/stores/new` | – | Partner, Referral history | 302 → `/store-create/organization/{org}` | – | missing: a partner makes a store in a dialog on the developer’s list |

## Store

| Reference | Ours | Reached from | Its redirects | Our redirects | Result |
|---|---|---|---|---|---|
| `/store/{store}` | `/store/{store}` | Side navigation | – | – | same |
| `/store/{store}/products` | `/store/{store}/products` | Side navigation | – | – | module off |
| `/store/{store}/orders` | `/store/{store}/orders` | Side navigation | – | – | module off |
| `/store/{store}/customers` | `/store/{store}/customers` | Side navigation | – | – | module off |
| `/store/{store}/growth` | `/store/{store}/growth` | Side navigation | – | – | module off |
| `/store/{store}/discounts` | `/store/{store}/discounts` | Side navigation | – | – | module off |
| `/store/{store}/analytics` | `/store/{store}/analytics` | Side navigation | – | – | module off |
| `/store/{store}/collections` | `/store/{store}/collections` | Side navigation | – | – | module off |
| `/store/{store}/purchase_orders` | `/store/{store}/purchase_orders` | Side navigation | – | – | module off |
| `/store/{store}/transfers` | `/store/{store}/transfers` | Side navigation | – | – | module off |
| `/store/{store}/customers/segments` | `/store/{store}/customers/segments` | Side navigation | – | – | module off |
| `/store/{store}/companies` | `/store/{store}/companies` | Side navigation | – | – | module off |
| `/store/{store}/products/inventory` | `/store/{store}/products/inventory` | Side navigation | the page adds `?location_id=…` | – | module off |
| `/store/{store}/products/{id}` | `/store/{store}/products/{id}` | A row of Products | – | – | module off |
| `/store/{store}/collections/{id}` | `/store/{store}/collections/{id}` | A row of Collections | – | – | module off |
| `/store/{store}/purchase_orders/{id}` | `/store/{store}/purchase_orders/{id}` | A row | – | – | module off |
| `/store/{store}/transfers/{id}` | `/store/{store}/transfers/{id}` | A row | – | – | module off |
| `/store/{store}/customers/segments/{id}` | `/store/{store}/customers/segments/{id}` | A row | – | – | module off |
| `/store/{store}/content/metaobjects` | `/store/{store}/content/metaobjects` | Side navigation | – | – | same |
| `/store/{store}/content/metaobjects/entries?savedViewId=…` | `/store/{store}/content/metaobjects/entries/{type}` | A view on Content types | – | 308 from the address with the id | different: we list the entries of one type at a time |
| `/store/{store}/content/metaobjects/entries/{type}/{id}` | `/store/{store}/content/metaobjects/entries/{type}/{id}` | A row of the entries | – | 308 from the address with the id | same |
| `/store/{store}/content/files` | `/store/{store}/content/files` | Side navigation | – | – | same |
| `/store/{store}/content/files/{id}/edit` | `/store/{store}/content/files/{id}/edit` | A row of Files | – | – | same |
| `/store/{store}/content/menus` | `/store/{store}/content/menus` | Side navigation | – | – | same |
| `/store/{store}/content/menus/new` | `/store/{store}/content/menus/new` | Menus | – | – | same |
| `/store/{store}/content/menus/{id}` | `/store/{store}/content/menus/{id}` | A row of Menus | – | – | same |
| `/store/{store}/content/articles` | `/store/{store}/content/articles` | Side navigation | – | 308 from `/store/{store}/blogs` | same |
| `/store/{store}/content/articles/new` | `/store/{store}/content/articles/new` | Blog posts | – | – | same |
| `/store/{store}/content/articles/{id}` | `/store/{store}/content/articles/{id}` | A row of Blog posts | – | – | same |
| `/store/{store}/content/blogs` | `/store/{store}/content/blogs` | Blog posts, Manage blogs | – | – | same |
| `/store/{store}/content/blogs/{id}` | `/store/{store}/content/blogs/{id}` | A row of Blogs | – | – | same |
| `/store/{store}/content/comments` | `/store/{store}/content/comments` | Blog posts, Manage comments | – | – | same |
| `/store/{store}/themes` | `/store/{store}/themes` | Side navigation | the link adds `?appLoadId=…` | – | same |
| `/store/{store}/themes/{id}/editor` (not in the capture; from memory of public pages) | `/store/{store}/themes/{id}/editor` | Themes, Edit theme | – | 308 from `/themes/editor?theme=…` | same |
| `/store/{store}/pages` | `/store/{store}/pages` | Side navigation | – | – | same |
| `/store/{store}/pages/new` | `/store/{store}/pages/new` | Pages | – | – | same |
| `/store/{store}/pages/{id}` | `/store/{store}/pages/{id}` | A row of Pages | – | – | same |
| `/store/{store}/online_store/preferences` | `/store/{store}/online_store/preferences` | Side navigation | – | 308 from `/store/{store}/preferences` | same |
| `/store/{store}/draft_orders` | `/store/{store}/draft_orders` | Orders | – | – | module off |
| `/store/{store}/markets` | `/store/{store}/markets` | Side navigation | – | – | module off |
| `/store/{store}/checkouts` | – | Orders | – | – | missing |
| `/store/{store}/markets/new` | – | Markets | – | – | missing |
| `/store/{store}/markets/{id}` | – | Markets | – | – | missing |
| `/store/{store}/markets/{id}/shipping` | – | Markets | – | – | missing |
| `/store/{store}/markets/graph` | – | Markets | – | – | missing |
| `/store/{store}/catalogs` | – | Markets | – | – | missing |
| `/store/{store}/rollouts` | – | Markets | – | – | missing |
| `/store/{store}/rollouts/new` | – | Rollouts | – | – | missing |
| `/store/{store}/growth/attribution` | – | Growth | – | – | missing |
| `/store/{store}/growth/autopilot` | – | Growth | – | – | missing |
| `/store/{store}/growth/campaigns` | – | Growth | – | – | missing |
| `/store/{store}/analytics/reports` | – | Analytics | – | – | missing |
| `/store/{store}/analytics/reports/{name}` | – | Reports | the page adds `?ql=…` | – | missing |
| `/store/{store}/analytics/live` | – | Analytics | – | – | missing |
| `/store/{store}/discounts/{id}` | – | A row of Discounts | – | – | missing |
| `/store/{store}/email_templates/{name}/edit` | `/store/{store}/email_templates/{name}/edit` | Settings, Notifications | – | – | same |

## Settings of a store

| Reference | Ours | Reached from | Its redirects | Our redirects | Result |
|---|---|---|---|---|---|
| `/store/{store}/settings` | `/store/{store}/settings` | Side navigation | in the page → `/settings/general` | in the page → `/store/{store}/settings/general`; a phone keeps the list | same |
| `/store/{store}/settings/general` | `/store/{store}/settings/general` | Settings list | – | – | same |
| `/store/{store}/settings/organization-details` | `/store/{store}/settings/organization-details` | Settings list | – | in the page → `/organization/{org}/settings/organization-details`; the row links there directly | different: we show it outside the store |
| `/store/{store}/settings/organization-account` | `/store/{store}/settings/organization-account` | Settings list | – | – | same |
| `/store/{store}/settings/organization-account/roles` | `/store/{store}/settings/organization-account/roles` | Users | – | 308 from `/store/{store}/settings/roles` | same |
| `/store/{store}/settings/organization-account/roles/{id}` | `/store/{store}/settings/organization-account/roles/{id}` | A row of Roles | – | 308 from `/store/{store}/settings/roles/{id}` | same |
| `/store/{store}/settings/plan` | – | Settings list | – | – | missing |
| `/store/{store}/settings/organization-billing` | `/store/{store}/settings/organization-billing` | Settings list, over `/settings/billing` | `/settings/billing` → here, in the page | 308 from `/store/{store}/settings/billing` | module off |
| `/store/{store}/settings/legal` | `/store/{store}/settings/legal` | Settings list | – | 308 from `/store/{store}/settings/policies` | same |
| `/store/{store}/settings/payments` | `/store/{store}/settings/payments` | Settings list | – | – | module off |
| `/store/{store}/settings/shipping` | `/store/{store}/settings/shipping` | Settings list | – | – | module off |
| `/store/{store}/settings/checkout` | `/store/{store}/settings/checkout` | Settings list | – | – | module off |
| `/store/{store}/settings/taxes` | `/store/{store}/settings/taxes` | Settings list | – | – | module off |
| `/store/{store}/settings/locations` | `/store/{store}/settings/locations` | Settings list | – | – | module off |
| `/store/{store}/settings/customer_accounts` | `/store/{store}/settings/customer_accounts` | Settings list | – | – | module off |
| `/store/{store}/settings/apps` | `/store/{store}/settings/apps` | Settings list | the page adds `?before=…&after=…&tab=…` | – | module off |
| `/store/{store}/settings/sales_channels` | `/store/{store}/settings/sales_channels` | Settings list | the page adds `?before=…&after=…&tab=…` | – | module off |
| `/store/{store}/settings/domains` | `/store/{store}/settings/domains` | Settings list | – | – | same |
| `/store/{store}/settings/notifications` | `/store/{store}/settings/notifications` | Settings list | – | – | same |
| `/store/{store}/settings/custom_data` | `/store/{store}/settings/custom_data` | Settings list | – | – | same |
| `/store/{store}/settings/languages` | `/store/{store}/settings/languages` | Settings list | – | – | same |
| `/store/{store}/settings/customer_events` | `/store/{store}/settings/customer_events` | Settings list | – | – | same |
| `/store/{store}/settings/privacy` | `/store/{store}/settings/privacy` | Settings list | – | – | same |
| `/store/{store}/settings/custom_data/{owner}/metafields` | `/store/{store}/settings/custom_data/{owner}/metafields` | Metafields and metaobjects | – | – | same |
| `/store/{store}/settings/custom_data/metaobjects/{type}` | `/store/{store}/settings/custom_data/metaobjects/{type}` | Metafields and metaobjects | – | 308 from `/store/{store}/content/metaobjects/{id}` | same |
| `/store/{store}/settings/general/store-contact-details` | `/store/{store}/settings/general/store-contact-details` | General | – | – | same |
| `/store/{store}/settings/general/metafields` | `/store/{store}/settings/general/metafields` | General | – | – | same |
| `/store/{store}/settings/general/branding` | `/store/{store}/settings/general/branding` | General | – | – | same |
| `/store/{store}/settings/general/audit` | `/store/{store}/settings/general/audit` | General | – | – | same |
| `/store/{store}/settings/network-policies` | `/store/{store}/settings/network-policies` | Settings list | – | – | same |
| `/store/{store}/settings/partner-payouts` | – | Settings list | – | – | missing |
| `/store/{store}/settings/partner-billing` | – | Settings list | – | – | missing |
| `/store/{store}/settings/organization-details/business-details/{id}` | `/store/{store}/settings/organization-details/business-details/{id}` | Organization | – | – | same |
| `/store/{store}/settings/organization-account/{id}` | `/store/{store}/settings/organization-account/{id}` | A row of Users | – | – | same |
| `/store/{store}/settings/organization-account/security` | `/store/{store}/settings/organization-account/security` | Users | – | – | same |
| `/store/{store}/settings/organization-billing/invoice/{id}` | – | Billing | – | – | missing |
| `/store/{store}/settings/payments/customizations` | – | Payments | – | – | missing |
| `/store/{store}/settings/customer_accounts/authentication` | – | Customer accounts | – | – | missing |
| `/store/{store}/settings/shipping/profiles/{id}` | – | Shipping | – | – | missing |
| `/store/{store}/settings/shipping/local_deliveries` | – | Shipping | – | – | missing |
| `/store/{store}/settings/shipping/pickup_in_store` | – | Shipping | – | – | missing |
| `/store/{store}/settings/shipping/templates/{id}` | – | Shipping | – | – | missing |
| `/store/{store}/settings/locations/{id}` | – | Locations | – | – | missing |
| `/store/{store}/settings/domains/{id}` | `/store/{store}/settings/domains/{id}` | Domains | – | – | same |
| `/store/{store}/settings/notifications/customer` | `/store/{store}/settings/notifications/customer` | Notifications | – | – | same |
| `/store/{store}/settings/notifications/staff` | `/store/{store}/settings/notifications/staff` | Notifications | – | – | same |
| `/store/{store}/settings/notifications/webhooks` | `/store/{store}/settings/notifications/webhooks` | Notifications | – | – | same |
| `/store/{store}/settings/legal/{policy}` | `/store/{store}/settings/legal/{policy}` | Policies | – | – | same |
| `/store/{store}/settings/legal/cancel-return-rules/{id}` | – | Policies | – | – | missing |
| `/store/{store}/settings/privacy/consent-banner` | `/store/{store}/settings/privacy/consent-banner` | Customer privacy | – | – | same |
| `/store/{store}/settings/privacy/dns` | `/store/{store}/settings/privacy/dns` | Customer privacy | – | – | same |

## Organization

| Reference | Ours | Reached from | Its redirects | Our redirects | Result |
|---|---|---|---|---|---|
| `/organization/{org}/settings/organization-details` | `/organization/{org}/settings/organization-details` | Partner and developer navigation, Organization settings; Settings of a store | through `/login?returnPath=…` | – | same |
| `/organization/{org}/settings/organization-account` | – | Side navigation | – | – | missing: people, roles and companies are parts of our Organization screen |
| `/organization/{org}/settings/organization-account/{id}` | – | A row of Users | – | – | missing: people, roles and companies are parts of our Organization screen |
| `/organization/{org}/settings/organization-account/roles` | – | Users | – | – | missing: people, roles and companies are parts of our Organization screen |
| `/organization/{org}/settings/organization-account/roles/{id}` | – | A row of Roles | – | – | missing: people, roles and companies are parts of our Organization screen |
| `/organization/{org}/settings/organization-account/security` | `/organization/{org}/settings/organization-account/security` | Users | – | – | same |
| `/organization/{org}/settings/network-policies` | `/organization/{org}/settings/network-policies` | Side navigation | – | – | same |
| `/organization/{org}/settings/partner-program` | `/organization/{org}/settings/partner-program` | Side navigation | – | – | same |
| `/organization/{org}/settings/partner-payouts` | – | Side navigation | – | – | missing |
| `/organization/{org}/settings/partner-billing` | – | Side navigation | – | – | missing |
| `/organization/{org}/settings/organization-details/business-details/{id}` | – | Organization | – | – | missing: people, roles and companies are parts of our Organization screen |

## Partner

| Reference | Ours | Reached from | Its redirects | Our redirects | Result |
|---|---|---|---|---|---|
| `/partners/{org}` | `/partners/{org}` | Start; there on a host of its own | – | – | same |
| `/partners/{org}/partner_leads` | `/partners/{org}/partner_leads` | Side navigation | – | – | same |
| `/partners/{org}/themes` | `/partners/{org}/themes` | Side navigation | – | – | same |
| `/partners/{org}/ads` | `/partners/{org}/ads` | App distribution | – | – | same |
| `/partners/{org}/apps` | `/dashboard/{org}/apps` | Side navigation, App distribution | – | 308 `/partners/{org}/apps` → `/dashboard/{org}/apps`; links go there directly | different: ADR 0001 keeps one list of apps, on the developer’s side |
| `/partners/{org}/apps/{id}/distribution` | `/partners/{org}/apps/{id}/distribution` | App | 302 → `/dashboard/{org}/apps/{id}/distribution/listing` → 302 → `/dashboard/{org}/apps/{id}/distribution` | 302 → `/dashboard/{org}/apps/{id}/distribution` | same |
| `/partners/{org}/apps/{id}/overview` | `/partners/{org}/apps/{id}/overview` | A row of App distribution | – | – | same |
| `/partners/{org}/apps/{id}/history` | `/partners/{org}/apps/{id}/history` | App | – | – | same |
| `/partners/{org}/apps/{id}/edit/embedded_app/navigation` | `/partners/{org}/apps/{id}/edit/embedded_app/navigation` | App | – | – | same |
| `/partners/{org}/notifications` | `/partners/{org}/notifications` | Top bar | – | – | same |
| `/partners/{org}/referral_history` | `/partners/{org}/referral_history` | Home | – | – | same |
| `/partners/{org}/partner_leads/{kind}` | `/partners/{org}/partner_leads/{kind}` | Sales | – | – | same |

## Developer

| Reference | Ours | Reached from | Its redirects | Our redirects | Result |
|---|---|---|---|---|---|
| `/dashboard/{org}` | `/dashboard/{org}` | Start; there on a host of its own | – | 307 → `/dashboard/{org}/stores` | different: we have no start page there, the list of stores is the first |
| `/dashboard/{org}/apps` | `/dashboard/{org}/apps` | Side navigation | – | – | same |
| `/dashboard/{org}/stores` | `/dashboard/{org}/stores` | Side navigation | – | – | same |
| `/dashboard/{org}/catalogs` | `/dashboard/{org}/catalogs` | Side navigation | – | – | same |
| `/dashboard/{org}/catalogs/new` | `/dashboard/{org}/catalogs/new` | Catalogs | – | – | same |
| `/dashboard/{org}/apps/{id}` | `/dashboard/{org}/apps/{id}` | A row of Apps | – | – | same |
| `/dashboard/{org}/apps/{id}/logs` | `/dashboard/{org}/apps/{id}/logs` | App | – | – | same |
| `/dashboard/{org}/apps/{id}/versions` | `/dashboard/{org}/apps/{id}/versions` | App | – | – | same |
| `/dashboard/{org}/stores/{id}` | `/dashboard/{org}/stores/{id}` | A row of Stores | – | – | same |
| `/dashboard/{org}/stores/collaborations/new` | `/dashboard/{org}/stores/collaborations/new` | Stores | – | – | same |
| `/dashboard/{org}/apps/{id}/settings` | `/dashboard/{org}/apps/{id}/settings` | App | – | – | same |
| `/dashboard/{org}/apps/{id}/settings/protected_customer_data` | – | App settings | – | – | missing |
| `/dashboard/{org}/apps/{id}/distribution` | `/dashboard/{org}/apps/{id}/distribution` | App | – | – | same |
| `/dashboard/{org}/apps/{id}/versions/new` | `/dashboard/{org}/apps/{id}/versions/new` | App | – | – | same |
| `/dashboard/{org}/apps/{id}/versions/{id}` | `/dashboard/{org}/apps/{id}/versions/{id}` | A row of Versions | – | – | same |

## Addresses that moved

An old address answers with 308 and keeps its query. The table that does it is `packages/contracts/src/moved-paths.ts`.
The former addresses of a content type are answered by a route of their own, because only the API knows the key of a type;
an id it does not know goes on with 307, and the page there says that it is not found.

| Our former address | Now |
|---|---|
| `/store/{store}/blogs/…` | `/store/{store}/content/articles/…` |
| `/store/{store}/navigation/…` | `/store/{store}/content/menus/…` |
| `/store/{store}/preferences` | `/store/{store}/online_store/preferences` |
| `/store/{store}/themes/editor?theme={id}` | `/store/{store}/themes/{id}/editor`; without a theme `/store/{store}/themes/current/editor` |
| `/store/{store}/content/metaobjects/new` | `/store/{store}/settings/custom_data/metaobjects/create` |
| `/store/{store}/content/metaobjects/{type-id}` | `/store/{store}/settings/custom_data/metaobjects/{type}` |
| `/store/{store}/content/metaobjects/{type-id}/entries/…` | `/store/{store}/content/metaobjects/entries/{type}/…` |
| `/store/{store}/settings/policies` | `/store/{store}/settings/legal` |
| `/store/{store}/settings/billing` | `/store/{store}/settings/organization-billing` |
| `/store/{store}/settings/roles/…` | `/store/{store}/settings/organization-account/roles/…` |
| `/create-store` | `/store-create` |
| `/partners/{org}/stores` | `/dashboard/{org}/stores` |
| `/partners/{org}/apps` | `/dashboard/{org}/apps` |
| `/partners/{org}/apps/{app}/versions` | `/dashboard/{org}/apps/{app}/versions` |
| `/partners/{org}/apps/{app}/functions` | `/dashboard/{org}/apps/{app}/monitoring/function` |
| `/partners/{org}/apps/{app}/monitoring/api_health` | `/dashboard/{org}/apps/{app}/monitoring/api_health` |

## Addresses only we have, or whose reference address was not captured

| Ours | Why |
|---|---|
| `/store/{store}/redirects` | the reference has the screen, its address was not captured |
| `/store/{store}/settings/custom_data/metaobjects/create` | the same; made after `…/metafields/create`, which was captured |
| `/store/{store}/content/metaobjects/entries/{type}/new` | the same |
| `/store/{store}/content/metaobjects/entries/{type}/import` | ours |
| `/store/{store}/content/metaobjects/entries/{type}/{id}/preview` | ours |
| `/store/{store}/settings/organization-account/new` | the reference has the screen, its address was not captured |
| `/store/{store}/messages` | ours |
| `/store/{store}/requests` | ours |
| `/store/{store}/products/partner-catalogs` | ours |
| `/store/{store}/settings/customer_events/pixels/custom/{id}` | the reference has the screen, its address was not captured |
| `/partners/{org}/team` | ours: the reference has the people under the organization |
| `/partners/{org}/settings` | ours |
| `/partners/{org}/payouts` | ours |
| `/confirm-store-email` | ours: opened from the mail that confirms a store’s email |
| `/store/{store}/activity/export` | ours: the activity log as a file |
| `/store-create` | for somebody without an organization |
| `/enter/{store}` | puts the session in the store, then leads to it |
