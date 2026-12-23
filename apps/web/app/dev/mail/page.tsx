/**
 * Web · app/dev/mail/page.tsx
 * The developer mailbox — what would have been sent.
 *
 * Exists because the local transport delivers nowhere, so a verification link
 * lives only in a log line. Without this, testing the email flows means reading
 * a URL out of server output and pasting it by hand.
 *
 * NO SESSION REQUIRED, because it is for whoever cannot sign in yet. So the
 * BROWSER asks the API, which answers only to its own machine. Asked from this
 * server, which is always local, it would answer for anybody who opened this.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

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

/** Read per request: the API's address is decided when this server starts. */
export const dynamic = 'force-dynamic';

export default function DevMailPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <DevMailbox source={`${BASE_URL}/${API_VERSION}/dev/mail?limit=50`} />;
}
