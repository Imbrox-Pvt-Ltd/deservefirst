/**
 * Web · app/login/page.tsx
 * Sign in. Deliberately outside /store, because it is the one screen that must
 * render without a store — or a session.
 *
 * A SERVER component now, which is a change worth noting: it used to read the
 * query string with a client hook, which meant Next could not prerender the
 * content and the served HTML was an empty shell filled in after hydration.
 * That is how a bug where a component resolved to `undefined` reached a browser
 * with the server logs completely clean. Reading `searchParams` as a prop puts
 * the markup back in the response.
 *
 * It also lets the sign-in methods be fetched here and passed down, so the
 * screen arrives with its full shape rather than growing buttons a moment
 * later.
 * Layer: web.
 */

import { SignIn } from '../../components/SignIn';
import { signInMethods } from '../../lib/sign-in-methods';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;

  // Round-tripped so signing in returns you to what you were opening, rather
  // than dumping you on a home page you did not ask for. The API sanitises it
  // against open redirects; this only picks the first value.
  const raw = params.returnPath;
  const returnPath = typeof raw === 'string' && raw.startsWith('/') ? raw : '/';

  const methods = await signInMethods('login', 'store');

  return <SignIn returnPath={returnPath} methods={methods} />;
}
