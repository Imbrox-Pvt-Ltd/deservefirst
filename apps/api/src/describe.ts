/**
 * describe.ts
 * The platform's surface, without starting it.
 *
 * Documentation generation must not need a database, a port or a running
 * server — a doc step that can fail for operational reasons is a doc step that
 * gets skipped, and then the reference drifts, which is the exact thing §26.2
 * exists to prevent.
 *
 * The controllers are built with stub services. Their handlers are never
 * invoked here; only method, path, permission and status are read.
 * Layer: composition root.
 */

import { ModuleRegistry, buildOpenApiDocument, type ModuleController } from './core';
import type { PartnerModuleController } from './core/http/controller';
import { platformManifest } from './core/platform.manifest';
import { authManifest } from './auth/auth.manifest';
import { catalogManifest } from './modules/catalog/catalog.manifest';
import { contentManifest } from './modules/content/content.manifest';
import { customersManifest } from './modules/customers/customers.manifest';
import { inventoryManifest } from './modules/inventory/inventory.manifest';
import { ordersManifest } from './modules/orders/orders.manifest';
import { paymentsManifest } from './modules/payments/payments.manifest';
import { deliveryManifest } from './modules/delivery/delivery.manifest';
import { distributionManifest } from './modules/distribution/distribution.manifest';
import { catalogAdoptionController, catalogsController } from './modules/catalogs/api';
import { catalogsManifest } from './modules/catalogs/catalogs.manifest';
import { adsManifest } from './modules/ads/ads.manifest';
import { adsController } from './modules/ads/api/ads.controller';
import { discountsManifest } from './modules/discounts/discounts.manifest';
import { discountsController } from './modules/discounts/api/discounts.controller';
import { giftCardsManifest } from './modules/gift-cards/gift-cards.manifest';
import { giftCardsController } from './modules/gift-cards/api/gift-cards.controller';
import { developerManifest } from './modules/developer/developer.manifest';
import { filesManifest } from './modules/files/files.manifest';
import { checkoutManifest } from './modules/checkout/checkout.manifest';
import { catalogController } from './modules/catalog/api/catalog.controller';
import { contentController } from './modules/content/api/content.controller';
import { commentController } from './modules/content/api/comment.controller';
import { customersController } from './modules/customers/api/customers.controller';
import { inventoryController } from './modules/inventory/api/inventory.controller';
import { ordersController } from './modules/orders/api/orders.controller';
import { deliveryController } from './modules/delivery/api';
import { filesController } from './modules/files/api';
import { paymentsController } from './modules/payments/api';
import { webhooksController } from './core/webhooks/webhooks.controller';
import { partnerController } from './auth/api/partner.controller';
import { storeProfileController } from './auth/api/store-profile.controller';
import { storeBrandController } from './auth/api/store-brand.controller';
import { businessEntityController } from './auth/api/business-entity.controller';
import { activityController } from './core/activity';
import { appsController } from './apps/api/apps.controller';
import { appMonitoringController } from './apps/api/monitoring.controller';
import { partnerAppsController } from './apps/api/partner-apps.controller';
import { partnerNoticesController } from './auth/api/partner-notices.controller';
import { distributionController } from './modules/distribution/api';
import { appsManifest } from './apps/apps.manifest';
import { billingManifest } from './billing/billing.manifest';
import {
  domainsController,
  privacyController,
  editorController,
  themeLibraryController,
  messagesController,
  notificationsController,
  accessController,
  preferencesController,
  redirectsController,
} from './storefront/api';
import { storefrontManifest } from './storefront/storefront.manifest';
import { functionsManifest } from './functions/functions.manifest';
import { billingController } from './billing/api/billing.controller';

/**
 * Stands in for a module's services while its routes are read.
 *
 * Property access has to SUCCEED — a controller may destructure its services or
 * capture them in a closure while it is being constructed — but calling one must
 * fail loudly, so this can never be mistaken for a working platform.
 */
function describeOnlyServices(): never {
  const proxy: unknown = new Proxy(function noop() {}, {
    get: () => proxy,
    apply: () => {
      throw new Error('describe.ts builds controllers to read their routes, never to run them.');
    },
  });
  return proxy as never;
}

const unused = describeOnlyServices();

export function describePlatform(): {
  registry: ModuleRegistry;
  controllers: readonly ModuleController[];
  partnerControllers: readonly PartnerModuleController[];
} {
  const registry = new ModuleRegistry();
  for (const manifest of [
    platformManifest,
    authManifest,
    catalogManifest,
    customersManifest,
    ordersManifest,
    paymentsManifest,
    deliveryManifest,
    distributionManifest,
    filesManifest,
    developerManifest,
    catalogsManifest,
    giftCardsManifest,
    checkoutManifest,
    contentManifest,
    inventoryManifest,
    appsManifest,
    billingManifest,
    storefrontManifest,
    functionsManifest,
  ]) {
    registry.register(manifest);
  }
  registry.seal();

  return {
    registry,
    // Organisation-scoped: these mount under /partners/{partnerId}/… and are
    // described separately because they carry no store header.
    partnerControllers: [
      adsController(unused),
      catalogsController(unused),
      appMonitoringController(unused),
      partnerAppsController(unused),
      distributionController(unused),
      partnerNoticesController(unused),
    ],
    controllers: [
      discountsController(unused),
      giftCardsController(unused),
      catalogController(unused),
      customersController(unused),
      ordersController(unused),
      deliveryController(unused),
      filesController(unused),
      paymentsController(unused),
      inventoryController(unused),
      contentController(unused),
      commentController(unused),
      // Core contributes routes too, and they are the ones an integrator needs
      // most — they are how a partner receives anything at all.
      webhooksController(unused),
      partnerController(unused),
      storeProfileController(unused),
      storeBrandController(unused),
      businessEntityController(unused),
      activityController(unused),
      catalogAdoptionController(unused),
      appsController(unused),
      billingController(unused),
      messagesController(unused, unused),
      notificationsController(unused),
      editorController(unused),
      themeLibraryController(unused),
      domainsController(unused),
      privacyController(unused),
      preferencesController(unused),
      accessController(unused),
      redirectsController(unused),
    ],
  };
}

export function generateOpenApi(version: string, serverUrl: string) {
  const { registry, controllers, partnerControllers } = describePlatform();
  return buildOpenApiDocument(
    registry,
    controllers,
    { version, title: 'DeserveFirst Admin API', serverUrl },
    partnerControllers,
  );
}
