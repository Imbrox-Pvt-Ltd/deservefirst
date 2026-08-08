/**
 * Distribution · config/index.ts
 * Where the settlement provider will be named.
 *
 * Deliberately empty of any processor. Payouts is a shell over whatever
 * provider an operator registers; hardcoding one here would make swapping it a
 * code change in a module that should not care who moves the money (§4.6).
 * Layer: config.
 */

export {};
