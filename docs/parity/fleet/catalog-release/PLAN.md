# Catalog release: plan

From a read of the code at 628e8d46 and the reference pictures, 25 December 2026. Nothing was run; claims come from reading.

## Fix before the module is switched on
1. Adding or renaming an option gives every variant a new id, no SKU, the product price and stock 0, without a warning (`catalog/domain/product.ts` buildVariantMatrix; `ProductVariants.tsx` survives).
2. A product without options gets no variant row, so it cannot be added to a cart and has no stock or SKU.
3. Product stock and inventory levels are two numbers that are not connected; orders change neither.
4. Tags, compare-at price and the Online Store tick are not stored although the screen says "Saved" (`ProductDetail.tsx`, `actions/products.ts`).
5. The "new" screen creates every product in USD, and stores an "Untitled" record on opening. New collections are public at once.
6. No way to add a product picture except the import.
7. `replaceVariants` is not in a transaction; receiving, shipping and cancelling book stock line by line without one.
8. Option order comes from JSON key order and may swap; the description is printed raw and no cleaning was found.
9. Themes read `products.inventory_quantity`, which only the seed writes: products show as sold out. Collections stop at 250.
10. Missing indexes on variants, images, product filters and inventory levels; no unique key on location + product + variant.

## Work packages
| | Package | Starts |
|---|---|---|
| WP0 | Foundation: variants, one stock number, transactions, columns, indexes | first |
| WP1 | Product editor and media | after WP0 |
| WP2 | Variant editor | after WP0, save bar agreed with WP1 |
| WP3 | Collections: product picker, order, image, sort, handle | with WP0 |
| WP4 | Inventory list, first stock, import and export | after WP0 |
| WP5 | Purchase orders and transfers | after WP0, `adjust` agreed with WP4 |
| WP6 | Lists, export, gift cards | gift cards with WP0, the rest after |
| WP7 | Storefront, themes, switching on and off | with WP0; availability after; switch-on test last |

One owner each: i18n files, `packages/contracts`, `screen-rights.ts`, `composition-root.ts`, `catalog.controller.ts`, migration numbers.
Reuse `apps/web/components/content/`: SaveFrame, PictureCard, ImageChooser, TagsField, TemplateCard, SearchListingCard, ConfirmDelete.
Add `keepOpen` on the catalog list and new pages. Tests to add: web screens, writes over HTTP, two stores kept apart, large catalogs.

## Decisions for the owner
Checkout off: browse only or cart with quote request. Selling when out of stock. Gift cards now or later. Purchase orders with or without
suppliers and costs. Largest catalog, and whether 100 variants is enough. Suggested without asking: stock per location is the truth;
chosen stores first; metrics strips, categories and sales channels later.
