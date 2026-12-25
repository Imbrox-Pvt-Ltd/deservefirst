/**
 * Web · lib/policy-slug.ts
 * What an address calls a policy. Asked by the page on the server and by the
 * list in the browser, so it stands in neither.
 * Layer: web/lib.
 */

/** `refund-policy` is `refund`; `terms-of-service` stays what it is. */
export const policySlug = (policy: { readonly handle: string }): string => policy.handle.replace(/-policy$/, '');
