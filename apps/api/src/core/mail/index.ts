/**
 * Core · mail/index.ts
 * The mail surface other code reaches for.
 * Layer: core.
 */

export * from './domain/mail';
export * from './domain/address';
export * from './domain/delivery';
export * from './application/mailer';
export * from './application/mail-queue';
export * from './application/developer-mailbox';
export * from './infrastructure/transports';
export * from './infrastructure/smtp-settings';
export * from './infrastructure/smtp-transport';
export * from './infrastructure/sealed-mail';
export * from './infrastructure/mail-message.repository';
export * from './domain/templates';
