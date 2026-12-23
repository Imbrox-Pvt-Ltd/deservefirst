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
 * Each wording exists in English and French, side by side, so a change to one
 * shows the other. The recipient's language picks it.
 *
 * Every link is absolute, because a relative URL in an email resolves against
 * the mail client and goes nowhere.
 * Layer: domain.
 */

import { headerText } from './address';

export interface MailTemplate {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

export type MailLanguage = 'en' | 'fr';

/** The first of these that names a language we write in, else English. `fr-CA` is French. */
export function mailLanguage(...locales: readonly (string | null | undefined)[]): MailLanguage {
  for (const locale of locales) {
    const language = locale?.trim().toLowerCase().split(/[-_]/)[0];
    if (language === 'en' || language === 'fr') return language;
  }
  return 'en';
}

/** Escapes anything that came from a person before it reaches html. */
function escape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const PASTE_LINK: Readonly<Record<MailLanguage, string>> = {
  en: 'If the button does not work, paste this into your browser:',
  fr: 'Si le bouton ne fonctionne pas, copiez cette adresse dans votre navigateur :',
};

interface Wording {
  readonly subject: string;
  readonly heading: string;
  /** Plain text. Both parts are made from it, so they cannot disagree. */
  readonly paragraphs: readonly string[];
  readonly action?: { readonly label: string; readonly url: string };
}

function compose(language: MailLanguage, brand: string, wording: Wording): MailTemplate {
  const { heading, paragraphs, action } = wording;
  const [first = '', ...rest] = paragraphs;
  return {
    subject: headerText(wording.subject),
    html: `<!doctype html>
<html lang="${language}"><body style="margin:0;padding:24px;background:#f1f2f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2429;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:32px;">
<tr><td style="font-size:18px;font-weight:700;padding-bottom:16px;">${escape(brand)}</td></tr>
<tr><td style="font-size:20px;font-weight:700;padding-bottom:12px;">${escape(heading)}</td></tr>
<tr><td style="font-size:14px;line-height:22px;padding-bottom:24px;">${paragraphs.map(escape).join('<br><br>')}</td></tr>
${
  action
    ? `<tr><td><a href="${escape(action.url)}" style="display:inline-block;background:#1f6feb;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:14px;font-weight:500;">${escape(action.label)}</a></td></tr>
<tr><td style="font-size:12px;line-height:18px;color:#5c6670;padding-top:20px;">${PASTE_LINK[language]}<br>${escape(action.url)}</td></tr>`
    : ''
}
</table></td></tr></table>
</body></html>`,
    text: `${[heading, first, ...(action ? [action.url] : []), ...rest].join('\n\n')}\n`,
  };
}

export function verifyEmailTemplate(input: {
  language: MailLanguage;
  brand: string;
  url: string;
  expiresInHours: number;
}): MailTemplate {
  const { brand, url, expiresInHours: hours } = input;
  const wording: Record<MailLanguage, Wording> = {
    en: {
      subject: `Confirm your email for ${brand}`,
      heading: 'Confirm your email',
      paragraphs: [`Confirm this address so we know we can reach you. The link works for ${hours} hours.`],
      action: { label: 'Confirm email', url },
    },
    fr: {
      subject: `Confirmez votre adresse e-mail pour ${brand}`,
      heading: 'Confirmez votre adresse e-mail',
      paragraphs: [
        `Confirmez cette adresse pour que nous sachions que nous pouvons vous joindre. Le lien est valable ${hours} heures.`,
      ],
      action: { label: 'Confirmer l’adresse', url },
    },
  };
  return compose(input.language, brand, wording[input.language]);
}

/**
 * The message a colleague gets when somebody adds them to an organisation.
 *
 * It names WHO invited them and WHAT they are being invited to. An unexplained
 * link asking for a password is indistinguishable from a phishing attempt, and
 * the recipient's correct response to that is to delete it.
 */
export function invitationTemplate(input: {
  language: MailLanguage;
  brand: string;
  url: string;
  organizationName: string;
  /** Null when nobody's name is known. */
  invitedByName: string | null;
  expiresInDays: number;
}): MailTemplate {
  const { brand, url, expiresInDays: days } = input;
  // Both are free text somebody chose, sent to a stranger: one short line each.
  const organization = headerText(input.organizationName, 80);
  const given = headerText(input.invitedByName ?? '', 80);
  const wording: Record<MailLanguage, Wording> = {
    en: {
      subject: `${given || 'A colleague'} invited you to ${organization}`,
      heading: 'You have been invited',
      paragraphs: [
        `${given || 'A colleague'} has invited you to work on ${organization} in ${brand}. The link works for ${days} days.`,
      ],
      action: { label: 'Accept the invitation', url },
    },
    fr: {
      subject: `${given || 'Un collègue'} vous invite à rejoindre ${organization}`,
      heading: 'Vous avez reçu une invitation',
      paragraphs: [
        `${given || 'Un collègue'} vous invite à travailler sur ${organization} dans ${brand}. Le lien est valable ${days} jours.`,
      ],
      action: { label: 'Accepter l’invitation', url },
    },
  };
  return compose(input.language, brand, wording[input.language]);
}

export function passwordResetTemplate(input: {
  language: MailLanguage;
  brand: string;
  url: string;
  expiresInMinutes: number;
}): MailTemplate {
  const { brand, url, expiresInMinutes: minutes } = input;
  // The second paragraph: somebody who did not ask for this needs to know that
  // ignoring it is enough, and that no change has happened yet.
  const wording: Record<MailLanguage, Wording> = {
    en: {
      subject: `Reset your ${brand} password`,
      heading: 'Reset your password',
      paragraphs: [
        `Use the link below to set a new password. It works for ${minutes} minutes and only once.`,
        'If you did not ask for this, ignore this email — your password has not changed.',
      ],
      action: { label: 'Set a new password', url },
    },
    fr: {
      subject: `Réinitialisez votre mot de passe ${brand}`,
      heading: 'Réinitialisez votre mot de passe',
      paragraphs: [
        `Utilisez le lien ci-dessous pour choisir un nouveau mot de passe. Il est valable ${minutes} minutes et ne fonctionne qu’une fois.`,
        'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail : votre mot de passe n’a pas changé.',
      ],
      action: { label: 'Choisir un nouveau mot de passe', url },
    },
  };
  return compose(input.language, brand, wording[input.language]);
}

/** What the command-line check sends. It holds no link, so nothing can be done with it. */
export function testEmailTemplate(input: { language: MailLanguage; brand: string }): MailTemplate {
  const { brand } = input;
  const wording: Record<MailLanguage, Wording> = {
    en: {
      subject: `Test email from ${brand}`,
      heading: 'Email works',
      paragraphs: [`Somebody who runs ${brand} sent this to check its email settings. There is nothing to do.`],
    },
    fr: {
      subject: `E-mail de test de ${brand}`,
      heading: 'L’envoi d’e-mails fonctionne',
      paragraphs: [
        `Une personne qui administre ${brand} a envoyé ce message pour vérifier les réglages d’e-mail. Vous n’avez rien à faire.`,
      ],
    },
  };
  return compose(input.language, brand, wording[input.language]);
}
