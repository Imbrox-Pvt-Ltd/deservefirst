/**
 * Web · components/SessionUnreadable.tsx
 * Who is signed in could not be read, so the page says so and offers a retry.
 *
 * Never the sign-in screen: the person may well be signed in, and a password
 * would not make the API answer. Only a 401 goes there.
 * Layer: web.
 */

import { refusal } from '../lib/api';
import { PlatformLoadError } from './platform/PlatformLoadError';

export function SessionUnreadable({
  error,
  resourceKey = 'error.resource.session',
}: {
  readonly error: unknown;
  readonly resourceKey?: string;
}) {
  return <PlatformLoadError titleKey="session.unreadable" resourceKey={resourceKey} error={refusal(error)} />;
}
