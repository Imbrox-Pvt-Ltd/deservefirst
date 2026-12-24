/**
 * next.config.ts
 * Admin app configuration. Workspace packages are transpiled rather than
 * pre-built so a change to the design system or contracts is picked up without
 * a separate build step.
 * Layer: config.
 */

import type { NextConfig } from 'next';

/**
 * Sent with every answer: pages, redirects, refusals and files alike.
 *
 * A shop under the admin's own parent domain counts as the same site, so a
 * frame there gets the session cookie, and a theme could lay this admin unseen
 * under its own buttons. Nothing of ours frames the admin: the theme editor
 * frames the shop, not the other way round.
 *
 * What a page may run is not restricted here. HTTPS only is for the server in
 * front to promise, docs/LAUNCH.md step 8, because only it knows.
 */
const GUARDS = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Other sites, an app's address among them, learn our name and not the page.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=()' },
];

const config: NextConfig = {
  headers: async () => [{ source: '/:path*', headers: GUARDS }],
  reactStrictMode: true,
  // No screen uses the framework's picture resizer, and left on it answers
  // anybody at /_next/image with a native decoder behind it. Off is a 404.
  images: { unoptimized: true },
  transpilePackages: ['@deservefirst/ui', '@deservefirst/contracts', '@deservefirst/config'],
  // The design system is reached only through @deservefirst/ui (§8.1), so that
  // is the package worth optimising imports for. It earns its keep: the login
  // screen is 128 kB of first-load JS with this on and 204 kB with it off.
  //
  // It also carries a sharp edge, which is why `build.mjs` exists. Next caches
  // its map of the barrel's exports. Add a NEW export to @deservefirst/ui and
  // build incrementally, and the stale map has no entry for it — so the import
  // resolves to `undefined` rather than failing, and React renders it as a
  // component. That surfaces in production only, as a minified error #130, on
  // whichever screen used the new component first. Build through `build.mjs`,
  // never `next build` directly.
  experimental: { optimizePackageImports: ['@deservefirst/ui'] },
};

export default config;
