/**
 * Core · mail/infrastructure/nodemailer-parts.d.ts
 * Types for the two parts of nodemailer the SMTP transport uses.
 *
 * The package names them in `exports`, which this project's module resolution
 * does not read. These lines point the compiler at the package's own types.
 * Layer: infrastructure.
 */

declare module 'nodemailer/lib/smtp-connection' {
  export { default } from 'nodemailer/dist/cjs/smtp-connection';
}

declare module 'nodemailer/lib/mail-composer' {
  export { default } from 'nodemailer/dist/cjs/mail-composer';
}
