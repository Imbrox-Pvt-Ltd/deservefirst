/**
 * Web · lib/action-limit.ts
 * Whether a file's text still fits in a server action.
 *
 * An action takes one megabyte, as does the API behind the CSV imports, and
 * one that is sent more fails before our code runs: the screen gets a crash and
 * no reason. So the screens ask first. A file that may be larger does not
 * belong here at all; it is streamed, see `lib/upload-file.ts`.
 * Layer: web/lib.
 */

/** Below the megabyte, with room for the other values in the same call. */
export const ACTION_TEXT_LIMIT_BYTES = 1000 * 1000;

/** Measured as it is sent: a quotation mark or a line break takes two bytes. */
export function fitsInAction(text: string): boolean {
  return new TextEncoder().encode(JSON.stringify(text)).byteLength <= ACTION_TEXT_LIMIT_BYTES;
}
