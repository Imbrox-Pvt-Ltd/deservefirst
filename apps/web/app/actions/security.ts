'use server';

/**
 * Web · app/actions/security.ts
 * The person's own security settings.
 *
 * Under /account rather than a store's settings, per §8.4: profile, password
 * and two-step belong to the PERSON and span every store they can open. Putting
 * them inside a store would mean turning two-step on twice for somebody with
 * two shops, and would leave a partner with no store nowhere to turn it on at
 * all.
 * Layer: web/actions.
 */

import { apiFetch } from '../../lib/api';

export interface EnrolmentStart {
  readonly ok: boolean;
  readonly secret?: string;
  readonly otpauthUrl?: string;
  readonly error?: string;
}

export async function beginMfaEnrolment(): Promise<EnrolmentStart> {
  try {
    const response = await apiFetch<{ secret: string; otpauthUrl: string }>('/auth/mfa/begin', {
      method: 'POST',
      body: '{}',
    });
    return { ok: true, ...response.data };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'The request failed' };
  }
}

export async function confirmMfaEnrolment(
  code: string,
): Promise<{ ok: boolean; recoveryCodes?: readonly string[]; error?: string }> {
  try {
    const response = await apiFetch<{ recoveryCodes: string[] }>('/auth/mfa/confirm', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    return { ok: true, recoveryCodes: response.data.recoveryCodes };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'The request failed' };
  }
}

/** Changing two-step sign-in asks for both, in every session. */
export interface BothFactors {
  readonly password: string;
  readonly code: string;
  /** The code is one of the recovery codes. */
  readonly useRecoveryCode: boolean;
}

export async function disableMfa({ password, code, useRecoveryCode }: BothFactors): Promise<{ ok: boolean; error?: string }> {
  try {
    await apiFetch('/auth/mfa/disable', {
      method: 'POST',
      body: JSON.stringify({ password, code, useRecoveryCode }),
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'The request failed' };
  }
}

export async function regenerateRecoveryCodes({ password, code, useRecoveryCode }: BothFactors): Promise<{
  ok: boolean;
  recoveryCodes?: readonly string[];
  error?: string;
}> {
  try {
    const response = await apiFetch<{ recoveryCodes: string[] }>('/auth/mfa/recovery-codes', {
      method: 'POST',
      body: JSON.stringify({ password, code, useRecoveryCode }),
    });
    return { ok: true, recoveryCodes: response.data.recoveryCodes };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'The request failed' };
  }
}
