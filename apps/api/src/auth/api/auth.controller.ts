/**
 * Auth · api/auth.controller.ts
 * Signing in, signing out, and asking who you are.
 *
 * These are the only endpoints on the platform that run WITHOUT a session, so
 * they cannot use the module controller contract — that contract guarantees an
 * authorised store scope, which is exactly what does not exist yet here. They
 * are registered directly by the transport instead, and the asymmetry is the
 * point rather than an oversight.
 * Layer: api.
 */

import type { StoreId } from '@deservefirst/contracts';

import { AuthenticationError, type AuthService } from '../application';
import type { Session } from '../domain';

export interface AuthRequest {
  readonly body: Readonly<Record<string, unknown>>;
  readonly cookie: string | null;
  readonly ip: string | null;
  readonly userAgent: string | null;
}

export interface LoginOutcome {
  readonly step: string;
  readonly rid: string;
  /**
   * Echoed back after a lookup so the next screen can show the address it is
   * about without the client having to keep its own copy in sync with ours.
   */
  readonly email?: string | null;
  /** Set only once the flow completes. */
  readonly session?: Session;
  readonly returnPath?: string | null;
  readonly stores?: readonly { id: string; handle: string; name: string }[];
}

/**
 * The device label a session is remembered by.
 *
 * Derived from the user agent rather than asked for, because the point is that
 * somebody reviewing their sessions recognises the row — "Chrome on macOS" does
 * that and a UUID does not.
 */
export function deviceLabelFor(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const browser = /Firefox\/|Edg\/|Chrome\/|Safari\//.exec(userAgent)?.[0]?.replace(/\/$/, '');
  const platform = /Mac OS X|Windows NT|Android|iPhone|Linux/.exec(userAgent)?.[0];
  const names: Record<string, string> = {
    'Mac OS X': 'macOS',
    'Windows NT': 'Windows',
    Edg: 'Edge',
  };
  const nice = (value: string | undefined) => (value ? (names[value] ?? value) : null);
  return [nice(browser), nice(platform)].filter(Boolean).join(' on ') || 'Unknown device';
}

export class AuthController {
  constructor(
    private readonly service: AuthService,
    /**
     * Sends the confirmation email after a signup.
     *
     * Optional so the controller can be constructed without a mailer in a test.
     * A missing one means no email, which is a quiet degradation — and the only
     * alternative is refusing to sign anybody up because mail is unavailable,
     * which is worse.
     */
    private readonly onAccountCreated?: (userId: string) => Promise<void>,
  ) {}

  /**
   * One endpoint for the whole login, driven by the flow's step.
   *
   * The alternative — an endpoint per step — lets a client post straight to the
   * last one. Here the server decides what comes next and the client only ever
   * reports what the person typed.
   */
  async login(request: AuthRequest): Promise<LoginOutcome> {
    const { body } = request;
    const device = {
      label: deviceLabelFor(request.userAgent),
      ipAddress: request.ip,
      userAgent: request.userAgent,
    };

    if (!body.rid) {
      const flow = await this.service.beginLogin({
        email: body.email === undefined ? undefined : String(body.email),
        returnPath: (body.returnPath ?? null) as string | null,
        // Only honoured HERE, when the flow is opened. Every later step reads
        // it back off the flow, so it cannot be switched halfway through.
        intent: body.intent === 'partner' ? 'partner' : 'store',
      });

      /**
       * Email and password together — an API client signing in in one call.
       *
       * It still walks the same state machine rather than jumping into the
       * middle of it: lookup first, then password. Skipping the lookup is what
       * left the flow waiting for a step nobody had answered, and a second way
       * to reach the password step is a second way to get it wrong.
       */
      if (body.password) {
        const email = String(body.email ?? '');
        const lookup = await this.service.submitLookup({ rid: flow.rid, email });

        if (lookup.next === 'signup') {
          // Deliberately the same message the password step gives, so a
          // one-shot caller cannot use this path to enumerate addresses.
          throw new AuthenticationError('Incorrect email or password.', 'auth.error.credentials');
        }

        const outcome = await this.service.submitPassword({
          rid: flow.rid,
          email,
          password: String(body.password),
        });
        return this.afterStep(flow.rid, outcome.next, device, body);
      }

      /**
       * An email on its own is a lookup: does this address have an account?
       * Answering here rather than making the client ask again is what lets
       * one round trip decide between the password screen and the signup one.
       */
      if (body.email !== undefined) {
        const outcome = await this.service.submitLookup({
          rid: flow.rid,
          email: String(body.email),
        });
        return { step: outcome.next, rid: flow.rid, email: outcome.flow.email };
      }

      return { step: flow.step, rid: flow.rid };
    }

    const rid = String(body.rid);

    /**
     * Signup, reached from a lookup that found nothing. Recognised by the
     * password arriving WITHOUT an email — the address is already on the flow,
     * and taking it from the body instead would let a caller register an
     * address the lookup never cleared.
     */
    if (body.newPassword !== undefined) {
      const outcome = await this.service.signupInFlow({
        rid,
        password: String(body.newPassword),
        firstName: body.firstName === undefined ? undefined : String(body.firstName),
        lastName: body.lastName === undefined ? undefined : String(body.lastName),
      });

      /**
       * Sent, but never allowed to fail the signup.
       *
       * The account exists by this point. Throwing here would leave somebody
       * registered, signed out, and looking at an error — with no way to try
       * again, because the address is now taken. An unsent confirmation is
       * recoverable from the resend endpoint; a half-finished signup is not.
       */
      try {
        await this.onAccountCreated?.(outcome.user.id);
      } catch (error) {
        console.warn(
          `WARN [Auth] account ${outcome.user.id} created but the confirmation email failed: ` +
            (error instanceof Error ? error.message : String(error)),
        );
      }

      return this.afterStep(rid, outcome.next, device, body);
    }

    // A bare email against an existing flow re-runs the lookup — which is what
    // "Change" on the signup screen does.
    if (body.email !== undefined && body.password === undefined) {
      const outcome = await this.service.submitLookup({ rid, email: String(body.email) });
      return { step: outcome.next, rid, email: outcome.flow.email };
    }

    if (body.password !== undefined) {
      const outcome = await this.service.submitPassword({
        rid,
        email: String(body.email ?? ''),
        password: String(body.password),
      });
      return this.afterStep(rid, outcome.next, device, body);
    }

    if (body.code !== undefined) {
      const flow = await this.service.submitMfa({
        rid,
        code: String(body.code),
        useRecoveryCode: body.useRecoveryCode === true,
      });
      // The flow now reports what it is WAITING for, so this is 'store-select'
      // and needs no translation. It used to need a ternary here precisely
      // because the field meant something else.
      return this.afterStep(rid, flow.step, device, body);
    }

    return this.afterStep(rid, 'store-select', device, body);
  }

  /** Completes when the flow can complete, and reports the next step when not. */
  private async afterStep(
    rid: string,
    step: string,
    device: { label: string; ipAddress: string | null; userAgent: string | null },
    body: Readonly<Record<string, unknown>>,
  ): Promise<LoginOutcome> {
    if (step === 'mfa') return { step, rid };

    const completed = await this.service.completeLogin({
      rid,
      ...(body.storeId ? { storeId: String(body.storeId) as StoreId } : {}),
      device,
    });

    // Authenticated, but a session with no store still cannot open anything.
    // Reporting "complete" here would tell the client it was finished while
    // every subsequent call failed for want of a store.
    return {
      step: completed.session.storeId ? 'complete' : 'store-select',
      rid,
      session: completed.session,
      returnPath: completed.returnPath,
    };
  }

  async signOut(sessionId: string): Promise<void> {
    await this.service.signOut(sessionId);
  }

  async switchStore(sessionId: string, storeId: StoreId) {
    return this.service.switchStore({ sessionId, storeId });
  }
}
