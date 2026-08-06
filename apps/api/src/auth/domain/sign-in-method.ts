/**
 * Auth · domain/sign-in-method.ts
 * How somebody proves who they are, as DATA rather than as markup.
 *
 * The reference shows a different set of methods on different screens — four
 * federated providers on its login, two on its signup — and adds to that set
 * over time. A screen that hard-codes buttons cannot express that, and every
 * new method becomes an edit in the one file nobody wants to touch. So the
 * screens ask what is available and render the answer.
 *
 * This is deliberately the SAME extension shape as payments and delivery
 * (§ ADR 0004): something registers itself, declares what it supports, and is
 * validated AT REGISTRATION rather than at the moment somebody is trying to use
 * it. A method that appears on the screen and then refuses is worse than one
 * that never appeared — the person has already committed to it.
 *
 * `strategy` is what the reference puts in `?signup_strategy=`, so the id here
 * and the id in the URL are the same string by construction rather than by
 * agreement.
 * Layer: domain.
 */

/**
 * Where a method may appear. A method is not automatically offered everywhere:
 * a federated provider that can create an account is a different proposition
 * from one that can only be used to come back to an existing one.
 */
export type SignInSurface = 'login' | 'signup';

/** What the flow was opened to do — see ADR 0005. */
export type FlowIntent = 'store' | 'partner';

export type SignInMethodKind =
  /** Something the person knows. Built in; cannot be unregistered. */
  | 'password'
  /** Something the device holds. WebAuthn. */
  | 'passkey'
  /** Somebody else vouches for them. OAuth/OIDC. */
  | 'federated';

export interface SignInMethod {
  /**
   * Stable, lowercase, url-safe. Travels in `?signup_strategy=` and is stored
   * against the identity, so renaming one orphans existing accounts.
   */
  readonly id: string;
  readonly kind: SignInMethodKind;
  /** Shown on the button. The provider's name, as a person would recognise it. */
  readonly label: string;
  /** Surfaces this method may be offered on. Empty means none — it is off. */
  readonly surfaces: readonly SignInSurface[];
  /**
   * Intents this method may be offered for. EMPTY MEANS "did not restrict
   * itself", never "supports nothing" — same convention as the payment and
   * delivery providers, and getting it backwards silently hides every method.
   */
  readonly intents: readonly FlowIntent[];
  /**
   * Where the browser is sent to begin. Absent for methods the platform
   * handles itself, which is only `password`.
   */
  readonly startUrl?: string;
  /**
   * False while a method is registered but not usable yet — it renders, and it
   * renders as unavailable. That is how the reference's screen keeps its shape
   * while a provider is still being built.
   */
  readonly available: boolean;
  /** Why it is unavailable. Shown to the merchant, not to the visitor. */
  readonly unavailableReason?: string;
}

export class SignInMethodError extends Error {
  readonly status = 400;
  constructor(id: string, detail: string) {
    super(`Sign-in method ${id}: ${detail}`);
    this.name = 'SignInMethodError';
  }
}

const ID_PATTERN = /^[a-z][a-z0-9-]{1,30}$/;

/**
 * Checked when a method registers, not when somebody presses it.
 *
 * The rules that matter are the ones that would otherwise fail in front of a
 * person mid-sign-in: an id that cannot survive a URL, a federated provider
 * with nowhere to send the browser, or a start URL that is not https — which
 * would carry an in-progress authentication over plaintext.
 */
export function assertSignInMethodValid(method: SignInMethod): void {
  if (!ID_PATTERN.test(method.id)) {
    throw new SignInMethodError(
      method.id || '(empty)',
      'id must be lowercase letters, digits and hyphens, starting with a letter',
    );
  }

  if (method.label.trim() === '') {
    throw new SignInMethodError(method.id, 'needs a label — it is what the button says');
  }

  if (method.kind === 'password' && method.startUrl !== undefined) {
    throw new SignInMethodError(method.id, 'is handled here and must not redirect elsewhere');
  }

  if (method.kind !== 'password') {
    if (!method.startUrl) {
      throw new SignInMethodError(method.id, 'needs a startUrl — there is nowhere to send anyone');
    }

    let url: URL;
    try {
      url = new URL(method.startUrl);
    } catch {
      throw new SignInMethodError(method.id, `startUrl is not a URL: ${method.startUrl}`);
    }

    /**
     * No localhost exception. A developer convenience here is a production
     * sign-in redirect over plaintext, and the two are the same code path.
     */
    if (url.protocol !== 'https:') {
      throw new SignInMethodError(method.id, 'startUrl must be https');
    }
  }

  if (!method.available && !method.unavailableReason?.trim()) {
    throw new SignInMethodError(
      method.id,
      'is unavailable and must say why — an unexplained disabled button is a support ticket',
    );
  }
}

/**
 * The password method. Registered by the platform and not removable.
 *
 * Every other method can be turned off. This one cannot, because it is the only
 * one that works when a third party is down, and a store whose sole federated
 * provider is unreachable would otherwise have nobody who can get in.
 */
export const PASSWORD_METHOD: SignInMethod = {
  id: 'password',
  kind: 'password',
  label: 'Continue with email',
  surfaces: ['login', 'signup'],
  // Empty: both intents.
  intents: [],
  available: true,
};

export class SignInMethodRegistry {
  private readonly methods = new Map<string, SignInMethod>();

  constructor(initial: readonly SignInMethod[] = [PASSWORD_METHOD]) {
    for (const method of initial) this.register(method);
  }

  register(method: SignInMethod): void {
    assertSignInMethodValid(method);
    if (this.methods.has(method.id)) {
      throw new SignInMethodError(method.id, 'is already registered');
    }
    this.methods.set(method.id, method);
  }

  unregister(id: string): void {
    if (id === PASSWORD_METHOD.id) {
      throw new SignInMethodError(id, 'cannot be removed — it is the fallback everything else needs');
    }
    this.methods.delete(id);
  }

  /**
   * What to show on one screen.
   *
   * Ordered by registration, with password first — it is the one that always
   * works, and burying it under providers a given person may not have is how a
   * login screen becomes a puzzle.
   */
  forSurface(surface: SignInSurface, intent: FlowIntent): readonly SignInMethod[] {
    const matches = [...this.methods.values()].filter(
      (method) =>
        method.surfaces.includes(surface) &&
        // Empty intents means unrestricted. See the field's comment.
        (method.intents.length === 0 || method.intents.includes(intent)),
    );

    return matches.sort((a, b) => {
      if (a.id === PASSWORD_METHOD.id) return -1;
      if (b.id === PASSWORD_METHOD.id) return 1;
      return 0;
    });
  }

  all(): readonly SignInMethod[] {
    return [...this.methods.values()];
  }
}
