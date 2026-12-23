/**
 * Core · mail/application/developer-mailbox.ts
 * Who may read captured email, which includes password-reset links.
 *
 * Whoever can read it can become anybody, so every condition here stands on
 * its own: the process says it is for development, nothing is really being
 * sent, and the reader is on this machine. Getting one setting wrong leaves
 * the other two.
 * Layer: application.
 */

/**
 * Whether the route exists at all. Takes NODE_ENV as it was given: only the
 * two words that mean development open it, and nothing at all does not.
 */
export const mailboxExists = (nodeEnv: string | undefined, mode: string): boolean =>
  (nodeEnv === 'development' || nodeEnv === 'test') && mode === 'memory';

const LOOPBACK = /^(::ffff:)?127(\.\d{1,3}){3}$|^::1$/;

/**
 * Whether the request came from this machine.
 *
 * A proxy on this machine makes everybody look local, and says who it is
 * speaking for in `x-forwarded-for`. The header can only ever refuse: what a
 * caller writes in it never makes a remote connection local.
 */
export function isLocalCaller(
  remoteAddress: string | undefined,
  forwardedFor: string | readonly string[] | undefined,
): boolean {
  const claimed = String(forwardedFor ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
  return [remoteAddress ?? '', ...claimed].every((address) => LOOPBACK.test(address));
}

/**
 * The origin allowed to read it from a browser: a page this machine served.
 *
 * The admin's mailbox page asks from the browser and not from its server. Its
 * server is always local, so asking from there would vouch for anybody.
 */
export function localOrigin(origin: string | undefined): string | null {
  if (!origin || !URL.canParse(origin)) return null;
  return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname) ? origin : null;
}
