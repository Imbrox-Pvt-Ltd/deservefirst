/**
 * Web · app/login/page.tsx
 * Kept as a redirect to /lookup.
 *
 * The captured reference calls this step "lookup", because that is what it does
 * — it asks whether an address is known before deciding what to ask next. This
 * path stays because it is in bookmarks, in the returnPath of older links, and
 * in muscle memory, and a 404 for a login URL is the worst possible 404.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') query.set(key, value);
  }

  const suffix = query.toString();
  redirect(suffix ? `/lookup?${suffix}` : '/lookup');
}
