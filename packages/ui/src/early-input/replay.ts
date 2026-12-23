/**
 * UI · early-input/replay.ts
 * Gives a field's early value to the app as if it were entered now.
 *
 * Through the browser's own events, so whatever listens to the field hears it
 * the usual way: its state, the unsaved mark, the leave warning, validation. That
 * also covers a bare `<input>` that is not a kit field.
 * Layer: ui.
 */

import type { EarlyInputs } from './early-input-script';

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const isTick = (field: Field): field is HTMLInputElement =>
  field.type === 'checkbox' || field.type === 'radio';

const isSelect = (field: Field): field is HTMLSelectElement => field.tagName === 'SELECT';

/** What the server drew in the field, whatever it shows now. */
export function serverValue(field: Field): string | boolean {
  if (isTick(field)) return field.defaultChecked;
  if (!isSelect(field)) return field.defaultValue;
  const options = Array.from(field.options);
  return (options.find((option) => option.defaultSelected) ?? options[0])?.value ?? '';
}

const shown = (field: Field): string | boolean => (isTick(field) ? field.checked : field.value);

function put(field: Field, value: string | boolean): void {
  if (isTick(field)) field.checked = Boolean(value);
  else field.value = String(value);
}

/** Enters `value` in the field and tells the app. */
export function enter(field: Field, value: string | boolean): void {
  if (field.type === 'file') {
    field.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  if (isSelect(field)) {
    field.value = String(value);
    field.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  // React ignores an event that brings the value it last saw in the field. So
  // the server's value goes in first, where React sees it, then the person's.
  if (isTick(field)) {
    field.checked = !value;
    field.click();
    return;
  }
  // Half a number reads as nothing; putting that back would erase what shows.
  if (value === '' && field.validity.badInput) return;
  const caret = document.activeElement === field ? [field.selectionStart, field.selectionEnd] : null;
  field.value = field.defaultValue;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
  if (caret && caret[0] !== null) field.setSelectionRange(caret[0]!, caret[1]!);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

const CREDENTIAL = /\b(?:username|email|current-password)\b/;

/**
 * Fields that show something nobody entered on this page: the browser refilled
 * them after a reload. The server's value is newer, so it goes back in, and the
 * screen shows what would be saved. A saved sign-in is the exception; some
 * browsers fill one without saying so.
 */
export function settleRefilled(early: EarlyInputs): void {
  for (const field of Array.from(document.querySelectorAll<Field>('input,textarea,select'))) {
    if (early.fields.has(field) || field.type === 'file' || shown(field) === serverValue(field)) continue;
    if (CREDENTIAL.test(field.getAttribute('autocomplete') ?? '')) early.fields.set(field, shown(field));
    else put(field, serverValue(field));
  }
}

/** One field at a time: each change is drawn before the next one is entered. */
export function replay(early: EarlyInputs): void {
  early.ready = true;
  const fields = [...early.fields] as [Field, string | boolean][];
  early.fields.clear();
  for (const [field, value] of fields) {
    // A word being composed arrives by itself when it is finished.
    if (!field.isConnected || field === early.composing) continue;
    if (field.type === 'file' || value !== serverValue(field)) enter(field, value);
  }
}
