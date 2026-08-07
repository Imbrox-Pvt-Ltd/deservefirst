/**
 * Web · lib/brand.ts
 * The product's name, for screens that render on the server.
 *
 * `themeMeta` comes from the design system and is fine in a client component,
 * but a server component reaching into the UI package pulls a client module
 * into a server render. This reads the same config directly.
 * Layer: web.
 */

import { branding } from '@deservefirst/config';

export const platformName = branding.platformName;
