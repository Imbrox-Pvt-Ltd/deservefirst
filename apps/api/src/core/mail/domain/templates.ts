/**
 * Core · mail/domain/templates.ts
 * The messages the platform sends.
 *
 * Plain functions returning a subject and both bodies, not a template engine.
 * There are a handful of transactional emails, they change rarely, and every
 * one of them has to be readable in a diff — a templating layer buys nothing
 * here and hides the one thing worth reviewing, which is the wording.
 *
 * THE HTML IS DELIBERATELY PRIMITIVE: tables and inline styles, no stylesheet,
 * no web font, no image. Mail clients are not browsers — several strip <style>
 * entirely — and a message that renders as unstyled text everywhere beats one
 * that renders beautifully in two clients and breaks in the rest.
 *
 * Every link is absolute, because a relative URL in an email resolves against
 * the mail client and goes nowhere.
 * Layer: domain.
 */

export interface MailTemplate {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

/** Escapes anything that came from a person before it reaches html. */
function escape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function layout(brand: string, heading: string, body: string, action?: { label: string; url: string }): string {
  return `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f1f2f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2429;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:32px;">
<tr><td style="font-size:18px;font-weight:700;padding-bottom:16px;">${escape(brand)}</td></tr>
<tr><td style="font-size:20px;font-weight:700;padding-bottom:12px;">${escape(heading)}</td></tr>
<tr><td style="font-size:14px;line-height:22px;padding-bottom:24px;">${body}</td></tr>
${
  action
    ? `<tr><td><a href="${escape(action.url)}" style="display:inline-block;background:#1f6feb;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:14px;font-weight:500;">${escape(action.label)}</a></td></tr>
<tr><td style="font-size:12px;line-height:18px;color:#5c6670;padding-top:20px;">If the button does not work, paste this into your browser:<br>${escape(action.url)}</td></tr>`
    : ''
}
</table></td></tr></table>
</body></html>`;
}

export function verifyEmailTemplate(input: {
  brand: string;
  url: string;
  expiresInHours: number;
}): MailTemplate {
  const body = `Confirm this address so we know we can reach you. The link works for ${input.expiresInHours} hours.`;

  return {
    subject: `Confirm your email for ${input.brand}`,
    html: layout(input.brand, 'Confirm your email', escape(body), {
      label: 'Confirm email',
      url: input.url,
    }),
    text: `Confirm your email\n\n${body}\n\n${input.url}\n`,
  };
}

/**
 * The message a colleague gets when somebody adds them to an organisation.
 *
 * It names WHO invited them and WHAT they are being invited to. An unexplained
 * link asking for a password is indistinguishable from a phishing attempt, and
 * the recipient's correct response to that is to delete it.
 */
export function invitationTemplate(input: {
  brand: string;
  url: string;
  organizationName: string;
  invitedByName: string;
  expiresInDays: number;
}): MailTemplate {
  const body = `${input.invitedByName} has invited you to work on ${input.organizationName} in ${input.brand}. The link works for ${input.expiresInDays} days.`;

  return {
    subject: `${input.invitedByName} invited you to ${input.organizationName}`,
    html: layout(input.brand, 'You have been invited', escape(body), {
      label: 'Accept the invitation',
      url: input.url,
    }),
    text: `You have been invited\n\n${body}\n\n${input.url}\n`,
  };
}

export function passwordResetTemplate(input: {
  brand: string;
  url: string;
  expiresInMinutes: number;
}): MailTemplate {
  const body = `Use the link below to set a new password. It works for ${input.expiresInMinutes} minutes and only once.`;

  return {
    subject: `Reset your ${input.brand} password`,
    html: layout(
      input.brand,
      'Reset your password',
      // Said in both parts: somebody who did not ask for this needs to know
      // that ignoring it is enough, and that no change has happened yet.
      `${escape(body)}<br><br>If you did not ask for this, ignore this email — your password has not changed.`,
      { label: 'Set a new password', url: input.url },
    ),
    text: `Reset your password\n\n${body}\n\n${input.url}\n\nIf you did not ask for this, ignore this email — your password has not changed.\n`,
  };
}
