/**
 * Web · app/reset-password/page.tsx
 * The destination of a reset email.
 *
 * The token is read here and handed down rather than being read in the browser,
 * so the screen renders with everything it needs in one pass.
 * Layer: web.
 */

import { ResetPassword } from '../../components/auth/ResetPassword';
import { resetStartsAfresh } from '../actions/confirm-address';

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : '';

  return <ResetPassword token={token} startsAfresh={token !== '' && (await resetStartsAfresh(token))} />;
}
