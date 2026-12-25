/**
 * Auth · domain/index.ts
 * Pure identity rules: the scope model, credentials, MFA, sessions and the
 * permission catalogue. No I/O, no framework — every rule here is testable
 * without a database (§14.1).
 * Layer: domain (pure).
 */

export * from './identity';
export * from './credentials';
export * from './mfa';
export * from './code-guesses';
export * from './session';
export * from './permissions';
export * from './partner';
export * from './messages';
export * from './verification';
export * from './system-roles';
export * from './store-profile';
export * from './platform-tenancy';
export * from './refusal';
export * from './account';
export * from './signup-policy';
export * from './store-access';
export * from './address-proof';
export * from './organization-security';
