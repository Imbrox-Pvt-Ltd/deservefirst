/**
 * Web · app/dev/mail/page.tsx
 * The developer mailbox — what would have been sent.
 *
 * Exists because the local transport delivers nowhere, so a verification link
 * lives only in a log line. Without this, testing the email flows means reading
 * a URL out of server output and pasting it by hand.
 *
 * NO SESSION REQUIRED, and that is safe only because the API refuses this
 * outright unless it is capturing mail locally — on a real transport the
 * endpoint 404s and this page shows why. The guard is the transport mode rather
 * than a permission, because a permission can be granted by mistake.
 * Layer: web.
 */

import { DevMailbox } from '../../../components/DevMailbox';

const API_VERSION = '2026-01';
const BASE_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';

export interface CapturedMail {
  readonly id: string;
  readonly to: readonly string[];
  readonly subject: string;
  readonly status: string;
  readonly createdAt: string;
  readonly metadata: Record<string, string> | null;
  readonly text: string;
  readonly links: readonly string[];
}

export default async function DevMailPage() {
  let messages: readonly CapturedMail[] | null = null;

  try {
    const response = await fetch(`${BASE_URL}/${API_VERSION}/dev/mail?limit=50`, {
      cache: 'no-store',
    });
    if (response.ok) {
      const body = await response.json();
      messages = body?.data?.messages ?? [];
    }
  } catch {
    // Null below distinguishes "not available" from "nothing sent yet".
  }

  return <DevMailbox messages={messages} />;
}
