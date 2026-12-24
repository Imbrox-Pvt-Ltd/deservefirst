/**
 * Web · lib/device-drafts.ts
 * Text that was typed and not saved, kept in this browser.
 *
 * One entry for each form that was open, under the person, the store and the
 * record, so nobody is shown another person's. It holds only the fields that
 * were changed, each with a mark of what the field said before: that is how a
 * field somebody has saved since is told from one that is still as it was.
 *
 * It is deleted when the form is saved or discarded, when the person signs out,
 * and after a week. Only forms that hand their fields over are kept, and none of
 * those has a password or a token in it.
 *
 * Storage can be full, or refused by the browser. When it is full the oldest kept
 * text makes room. When that is not enough nothing is kept, and the form works
 * as it would without this. Nobody is told that their text is being kept, so
 * nobody relies on a copy that could not be made.
 * Layer: web/lib.
 */

const PREFIX = 'df.unsaved.v1';
/** When somebody last signed out here, for the tabs still open. */
const FORGOTTEN = `${PREFIX}.forgotten`;
export const DRAFT_KEEP_MS = 7 * 24 * 60 * 60 * 1000;

export interface DraftOwner {
  readonly person: string;
  readonly store: string;
}

export interface DeviceDraft {
  /** When it was last typed in. */
  readonly at: string;
  readonly fields: Readonly<Record<string, { readonly was: string; readonly now: unknown }>>;
  /** Kept by somebody who was told of a newer version and asked to see it. */
  readonly reloaded?: boolean;
}

export interface FoundDraft extends DeviceDraft {
  readonly key: string;
}

/** A short mark of a value, only ever compared with another. */
export function markOf(value: unknown): string {
  const text = JSON.stringify(value) ?? '';
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  return `${text.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

const part = encodeURIComponent;

/** Where a record's drafts are. `record` is `new` for one that was never saved. */
export const draftPlace = ({ person, store }: DraftOwner, kind: string, record: string): string =>
  `${[PREFIX, part(person), part(store), part(kind), part(record)].join('|')}|`;

function storage(): Storage | null {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function keysUnder(prefix: string): string[] {
  const kept = storage();
  if (!kept) return [];
  const keys: string[] = [];
  for (let i = 0; i < kept.length; i += 1) {
    const key = kept.key(i);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  return keys;
}

function read(key: string): FoundDraft | null {
  try {
    const draft = JSON.parse(storage()?.getItem(key) ?? '') as DeviceDraft;
    const age = Date.now() - Date.parse(draft.at);
    return age < DRAFT_KEEP_MS && draft.fields ? { key, at: draft.at, fields: draft.fields, reloaded: draft.reloaded === true } : null;
  } catch {
    return null;
  }
}

export function removeDraft(key: string): void {
  storage()?.removeItem(key);
}

/** The changed fields of a form, or nothing when it says what was saved. */
export function changedFields(base: object, form: object): DeviceDraft['fields'] {
  const before = base as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(form)
      .filter(([name, now]) => JSON.stringify(now) !== JSON.stringify(before[name]))
      .map(([name, now]) => [name, { was: markOf(before[name]), now }]),
  );
}

export function writeDraft(key: string, fields: DeviceDraft['fields'], reloaded = false): void {
  if (Object.keys(fields).length === 0) return removeDraft(key);
  const text = JSON.stringify({ at: new Date().toISOString(), fields, ...(reloaded ? { reloaded } : {}) });
  const oldest = () => allDrafts().filter((draft) => draft.key !== key).at(-1);
  // Browsers give a whole site about five million characters.
  for (let spare = oldest(); ; spare = oldest()) {
    try {
      storage()?.setItem(key, text);
      return;
    } catch {
      // Alone and still too long: what was kept a moment ago stays.
      if (!spare) return;
      removeDraft(spare.key);
    }
  }
}

/** Newest first. Whatever is too old or cannot be read is deleted on the way. */
function allDrafts(): FoundDraft[] {
  const found: FoundDraft[] = [];
  for (const key of keysUnder(`${PREFIX}|`)) {
    const draft = read(key);
    if (!draft) removeDraft(key);
    else found.push(draft);
  }
  return found.sort((a, b) => b.at.localeCompare(a.at));
}

export const draftsIn = (place: string): FoundDraft[] =>
  allDrafts().filter((draft) => draft.key.startsWith(place));

/** For signing out: the next person at this computer finds nothing. */
export function forgetDrafts(): void {
  for (const key of keysUnder(`${PREFIX}|`)) removeDraft(key);
  try {
    storage()?.setItem(FORGOTTEN, String(Date.now()));
  } catch {
    // Refused altogether: then there was nothing to forget.
  }
}

/**
 * Set by /logout, which runs on the server and cannot reach this storage; the
 * screen it leads to then does. A cookie and not a word in the address, or a
 * link on any other site could delete somebody's text.
 */
export const SIGNED_OUT_COOKIE = 'df_signed_out';

export function forgetDraftsAfterSignOut(): void {
  if (!document.cookie.split('; ').includes(`${SIGNED_OUT_COOKIE}=1`)) return;
  forgetDrafts();
  document.cookie = `${SIGNED_OUT_COOKIE}=; path=/; max-age=0`;
}

/** Whether somebody signed out, in any tab, after `time`. */
export const forgottenSince = (time: number): boolean => Number(storage()?.getItem(FORGOTTEN) ?? 0) >= time;

/**
 * A draft with its parts as the form has them now. Text was once kept with the
 * search listing, or the store's own fields, as one value. When that whole is
 * still as it was, so is each part of it; when it is not, nobody can say which
 * part somebody saved since, so none is put back over it.
 */
export function inParts(fields: DeviceDraft['fields'], base: object): DeviceDraft['fields'] {
  const saved = base as Record<string, unknown>;
  return Object.fromEntries(Object.entries(fields).flatMap(([name, field]) => {
    const { was, now } = field;
    const names = Object.keys(saved).filter((key) => key.startsWith(`${name}.`));
    if (name in saved || names.length === 0 || typeof now !== 'object' || now === null || Array.isArray(now)) return [[name, field]];
    const whole = Object.fromEntries(names.map((key) => [key.slice(name.length + 1), saved[key]]));
    const same = was === markOf(whole);
    return Object.entries(now)
      .filter(([key, value]) => markOf(value) !== markOf(whole[key]))
      .map(([key, value]) => [`${name}.${key}`, { was: same ? markOf(whole[key]) : '', now: value }]);
  }));
}

const isNothing = (value: unknown): boolean =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

/** The same kind of value, so that a damaged copy cannot break the form. */
function isLike(value: unknown, saved: unknown): boolean {
  if (value === null || saved === null || saved === undefined) return typeof value !== 'function';
  return typeof value === typeof saved && Array.isArray(value) === Array.isArray(saved);
}

export interface SortedDraft {
  /** Fields that can go back without covering anything newer. */
  readonly safe: Readonly<Record<string, unknown>>;
  /** Everything else: saved or typed in since, or no longer a field of this form. To be named and copied, never dropped. */
  readonly behind: Readonly<Record<string, unknown>>;
}

/**
 * `locked`: the reader may not change the form, so nothing goes back into it.
 * After a reload everything may go back, over what was saved too: the person
 * has seen that version, and is told that theirs is the older one.
 */
export function sortDraft({ fields, reloaded }: DeviceDraft, base: object, form: object, locked = false): SortedDraft {
  const saved = base as Record<string, unknown>;
  const typed = form as Record<string, unknown>;
  const safe: Record<string, unknown> = {};
  const behind: Record<string, unknown> = {};
  for (const [name, { was, now }] of Object.entries(fields)) {
    const mark = markOf(now);
    // It got there after all, or was typed again.
    if (mark === markOf(typed[name])) continue;
    if (!(name in saved) && isNothing(now)) continue;
    const before = markOf(saved[name]);
    const fits = name in saved && isLike(now, saved[name]);
    const untouched = fits && !locked && (reloaded || was === before) && before === markOf(typed[name]);
    (untouched ? safe : behind)[name] = now;
  }
  return { safe, behind };
}
