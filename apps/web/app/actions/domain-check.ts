'use server';

/**
 * Web · app/actions/domain-check.ts
 * Asks for a domain's DNS to be read, and brings back what was found.
 *
 * The finding comes as a catalogue key and its values, so the screen can say it
 * in the reader's language. The platform still decides which finding it is.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { apiFetch } from '../../lib/api';

export interface DomainFinding {
  readonly reason: string;
  readonly params: Readonly<Record<string, string>>;
}

export async function checkDomain(
  handle: string,
  id: string,
): Promise<{ readonly ok: boolean; readonly error?: string; readonly finding?: DomainFinding }> {
  try {
    const { data } = await apiFetch<DomainFinding>(`/storefront/domains/${id}/verify`, {
      method: 'POST',
    });
    revalidatePath(`/store/${handle}/settings/domains`);
    return { ok: true, finding: { reason: data.reason, params: data.params } };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : undefined };
  }
}
