/**
 * Storefront · domain/publishing.ts
 * What it means to publish a theme, and what must be true first.
 *
 * The model is **immutable versions and a pointer swap**, and that choice
 * answers three questions at once.
 *
 * *Is it atomic?* Theme files live in object storage, which is not transactional
 * with the database — so "write the files, then update the row" has a window
 * where a store is half-published. Writing a NEW version and then moving a
 * pointer means the only transactional step is a row update, which the database
 * already guarantees. Nothing a customer can reach is ever partially written.
 *
 * *Is it recoverable?* The previous version still exists, so rolling back is
 * moving the pointer again. A merchant who publishes on a Friday and regrets it
 * does not need a backup; they need one click.
 *
 * *Can a bad theme take the store down?* Not without being asked twice. A
 * publish renders the affected templates first and refuses if any of them fail.
 * That is the difference between a broken editor and a broken storefront.
 * Layer: domain (pure).
 */

import { placeOf, type ThemeProblem } from './theme-problem';

export type ThemeRole = 'main' | 'unpublished' | 'development';

export interface ThemeRecord {
  readonly id: string;
  readonly name: string;
  readonly role: ThemeRole;
  /** The immutable version this theme currently serves. */
  readonly versionRef: string;
  readonly updatedAt?: string;
}

/** Why one file or template cannot be shown. */
export interface PublishFailure {
  /** A template, or the file and line at fault. */
  readonly template: string;
  readonly reason: string;
  /** The reason as a catalogue key, when it has one. */
  readonly key?: string;
  readonly params?: Readonly<Record<string, string>>;
}

export const failureOf = (problem: ThemeProblem): PublishFailure => ({
  template: placeOf(problem),
  reason: problem.reason,
  key: problem.key,
  params: problem.params,
});

export class PublishError extends Error {
  constructor(
    readonly code: 'would_break' | 'has_errors' | 'nothing_to_publish' | 'not_found' | 'no_rollback',
    message: string,
    readonly failures: readonly PublishFailure[] = [],
  ) {
    super(message);
    this.name = 'PublishError';
  }
}

/**
 * The row changes a publish makes, decided before anything is written.
 *
 * Returned as data rather than performed, so the transaction that applies it is
 * one obvious block a reader can check — and so this rule is testable without a
 * database.
 */
export interface RoleChange {
  readonly promote: { themeId: string; versionRef: string };
  /** The theme that stops being live, if there was one. */
  readonly demote: { themeId: string } | null;
}

/**
 * Decides the role changes for publishing a theme.
 *
 * Publishing the theme that is ALREADY live is the common case — a merchant
 * editing their live theme and shipping the change — and it must not demote
 * anything. Treating it as a swap would briefly leave a store with no main
 * theme, which is a storefront that answers nothing.
 */
export function planPublish(
  publishing: ThemeRecord,
  currentMain: ThemeRecord | null,
  newVersionRef: string,
): RoleChange {
  const alreadyLive = currentMain?.id === publishing.id;

  return {
    promote: { themeId: publishing.id, versionRef: newVersionRef },
    demote: alreadyLive || !currentMain ? null : { themeId: currentMain.id },
  };
}

/**
 * Whether a rollback is possible, and to what.
 *
 * The previous version of the live theme, not the previously-live theme. Those
 * differ when a merchant published edits to the theme that was already live,
 * which is the usual case — rolling back should undo the edit, not swap to a
 * theme they abandoned months ago.
 */
export function planRollback(
  live: ThemeRecord,
  history: readonly { versionRef: string; publishedAt: string }[],
): { themeId: string; versionRef: string } {
  const previous = history
    .filter((entry) => entry.versionRef !== live.versionRef)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0];

  if (!previous) {
    throw new PublishError(
      'no_rollback',
      'This theme has only ever been published once, so there is nothing to roll back to.',
    );
  }

  return { themeId: live.id, versionRef: previous.versionRef };
}

export interface PreflightResult {
  readonly ok: boolean;
  readonly failures: readonly PublishFailure[];
  /** Files no page of the check needed, and which cannot be shown. Asked for with the whole theme. */
  readonly broken?: readonly PublishFailure[];
  /** Real, and not worth blocking a publish over. See `isThemeBug`. */
  readonly warnings: readonly { template: string; reason: string }[];
  /** Templates that rendered, for the confirmation the merchant sees. */
  readonly checked: readonly string[];
}

/**
 * Whether a render failure is a bug in the theme or an artefact of the check.
 *
 * This distinction is the whole difficulty of preflight, and getting it wrong
 * is bad in both directions.
 *
 * The check renders with no products, collections or customer, because a check
 * that needed real data could never let a NEW store publish. So a section
 * reaching for `product.title` fails here and works perfectly in front of a
 * customer — blocking on that would make most real themes unpublishable.
 *
 * But a missing filter, an unclosed tag or a syntax error fails for **every**
 * visitor regardless of data. Those are not artefacts; they are a page a
 * customer will never see rendered, and a merchant about to ship one should be
 * stopped.
 *
 * So the rule is not "did anything fail" — it is "would this have failed with
 * real data too".
 */
export function isThemeBug(reason: string): boolean {
  return [
    /undefined filter/i,
    /undefined tag/i,
    // slow-pattern: one line of an error we wrote, about one tag.
    /tag .* not closed/i,
    /unexpected token/i,
    /was never closed/i,
    /parse error/i,
    /illegal/i,
  ].some((pattern) => pattern.test(reason));
}

/**
 * Turns render results into a publish decision.
 *
 * A template that fails outright always blocks. A section that fails blocks
 * only when its reason would fail with real data too — see `isThemeBug`.
 */
export function decidePublish(
  results: readonly {
    template: string;
    error: string | null;
    sectionFailures?: readonly { section: string; reason: string; problem?: ThemeProblem }[];
  }[],
): PreflightResult {
  const failures: PublishFailure[] = [];
  // A header is on every page, and is wrong once.
  const told = new Set<string>();
  const warnings: { template: string; reason: string }[] = [];

  for (const result of results) {
    if (result.error !== null) {
      failures.push({ template: result.template, reason: result.error });
      continue;
    }

    for (const failure of result.sectionFailures ?? []) {
      if (failure.problem && failure.problem.kind !== 'other') {
        const named = failureOf(failure.problem);
        const once = `${named.template} ${named.reason}`;
        if (!told.has(once)) failures.push(named);
        told.add(once);
        continue;
      }
      const entry = {
        template: result.template,
        reason: `${failure.section}: ${failure.reason}`,
      };
      (isThemeBug(failure.reason) ? failures : warnings).push(entry);
    }
  }

  return {
    ok: failures.length === 0,
    failures,
    warnings,
    checked: results.map((result) => result.template),
  };
}

/**
 * One file in a theme version.
 *
 * `contents` is a string for templates and a Buffer for everything else. A
 * theme's images and fonts are not text, and treating them as text is not a
 * rounding error: decoding a PNG as UTF-8 and re-encoding it turned an 88-byte
 * file into 118 bytes of replacement characters, and the storefront served it.
 */
export interface ThemeFile {
  readonly path: string;
  readonly contents: string | Buffer;
}

/**
 * A version reference, derived from what is in it.
 *
 * Content-addressed rather than sequential: two publishes of an identical theme
 * produce the same reference, so republishing without changes writes nothing
 * and cannot create a second copy of the same bytes. It also means a reference
 * cannot point at content that changed underneath it, which is what makes
 * rollback trustworthy.
 */
export function versionRefFor(files: readonly ThemeFile[]): string {
  const hash = new VersionHash();
  for (const file of inVersionOrder(files)) hash.add(file);
  return hash.ref();
}

/** Sorted, so the same files in a different order are the same version. */
export function inVersionOrder(files: readonly ThemeFile[]): readonly ThemeFile[] {
  return [...files].sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * A short, stable hash of a theme, one file at a time.
 *
 * FNV-1a rather than a cryptographic digest: this identifies a version, it does
 * not authenticate one. A collision would mean two different themes sharing a
 * reference, so the 64-bit width matters, but resistance to a deliberate attack
 * does not — the input is the merchant's own files.
 *
 * The 64 bits are held as two integers. With one BigInt it was thirty-five
 * times slower, and a large theme stopped the platform for five seconds.
 */
export class VersionHash {
  private high = 0xcbf29ce4 | 0;
  private low = 0x84222325 | 0;
  private first = true;

  add(file: ThemeFile): void {
    this.text(`${this.first ? '' : '\u0001'}${file.path}\u0000`);
    this.text(typeof file.contents === 'string' ? file.contents : file.contents.toString('base64'));
    this.first = false;
  }

  ref(): string {
    const hex = (half: number) => (half >>> 0).toString(16).padStart(8, '0');
    return `v_${hex(this.high)}${hex(this.low)}`;
  }

  /** Multiplies by the 64-bit FNV prime, which is 2^40 + 0x1b3. */
  private text(input: string): void {
    let { high, low } = this;
    for (let index = 0; index < input.length; index++) {
      const mixed = low ^ input.charCodeAt(index);
      const bottom = (mixed & 0xffff) * 0x1b3;
      const carry = ((mixed >>> 16) * 0x1b3 + (bottom >>> 16)) >>> 16;
      low = Math.imul(mixed, 0x1b3);
      high = (Math.imul(high, 0x1b3) + carry + (mixed << 8)) | 0;
    }
    this.high = high;
    this.low = low;
  }
}
