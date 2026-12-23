/**
 * Web · app/dev/mail/page.tsx
 * The developer mailbox — what would have been sent.
 *
 * Exists because the local transport delivers nowhere, so a verification link
 * lives only in a log line. Without this, testing the email flows means reading
 * a URL out of server output and pasting it by hand.
 *
 * NO SESSION REQUIRED, because it is for whoever cannot sign in yet. That is
 * safe only while it does not exist outside development and answers only to
 * this machine, here and again in the endpoint behind it: it shows
 * password-reset links to anybody who can open it.
 * Layer: web.
 */

import { headers } from 'next/headers';
import { notFound } from 'next/navigation';

import { DevMailbox } from '../../../components/DevMailbox';

const API_VERSION = '2026-01';
const BASE_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';

const LOOPBACK = /^(::ffff:)?127(\.\d{1,3}){3}$|^::1$/;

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
  // The API sees this server and not the reader, so it is told who is asking.
  const reader = (await headers()).get('x-forwarded-for') ?? '';
  const local = reader.split(',').every((address) => LOOPBACK.test(address.trim()));
  if (!['development', 'test'].includes(process.env.NODE_ENV ?? '') || !local) notFound();

  let messages: readonly CapturedMail[] | null = null;

  try {
    const response = await fetch(`${BASE_URL}/${API_VERSION}/dev/mail?limit=50`, {
      cache: 'no-store',
      headers: { 'x-forwarded-for': reader },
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
