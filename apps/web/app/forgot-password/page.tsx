/**
 * Web · app/forgot-password/page.tsx
 * Asking for a reset link.
 *
 * Carries the address forward from the sign-in screen when there is one, so
 * somebody who has already typed it does not type it twice.
 * Layer: web.
 */

import { ForgotPassword } from '../../components/auth/ForgotPassword';

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const email = typeof params.email === 'string' ? params.email : '';

  return <ForgotPassword initialEmail={email} />;
}
