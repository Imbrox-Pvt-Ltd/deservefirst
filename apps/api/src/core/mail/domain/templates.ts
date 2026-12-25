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

const BUTTON =
  'display:inline-block;background:#1f6feb;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:14px;font-weight:500;';

interface Wording {
  readonly subject: string;
  readonly heading: string;
  /** Plain text. Both parts are made from it, so they cannot disagree. */
  readonly paragraphs: readonly string[];
  /** Somebody else's words, set apart and with their line breaks kept. */
  readonly quoted?: string;
  readonly action?: { readonly label: string; readonly url: string };
}

/** Everything a message has around its own rows: the page, the sheet and whose name it stands under. */
function framed(language: MailLanguage, heading: string, rows: string): string {
  return `<!doctype html>
<html lang="${language}"><body style="margin:0;padding:24px;background:#f1f2f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2429;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:32px;">
<tr><td style="font-size:18px;font-weight:700;padding-bottom:16px;">${escape(heading)}</td></tr>
${rows}
</table></td></tr></table>
</body></html>`;
}

function compose(language: MailLanguage, brand: string, wording: Wording): MailTemplate {
  const { heading, paragraphs, quoted, action } = wording;
  const [first = '', ...rest] = paragraphs;
  return {
    subject: headerText(wording.subject),
    html: framed(language, brand, `<tr><td style="font-size:20px;font-weight:700;padding-bottom:12px;">${escape(heading)}</td></tr>
<tr><td style="font-size:14px;line-height:22px;padding-bottom:24px;">${paragraphs.map(escape).join('<br><br>')}</td></tr>${
  quoted === undefined
    ? ''
    : `
<tr><td style="font-size:14px;line-height:22px;padding:0 0 24px;"><div style="border-left:3px solid #d0d5da;padding-left:12px;overflow-wrap:anywhere;">${escape(quoted).replace(/\n/g, '<br>')}</div></td></tr>`
}
${
  action
    ? `<tr><td><a href="${escape(action.url)}" style="${BUTTON}">${escape(action.label)}</a></td></tr>
<tr><td style="font-size:12px;line-height:18px;color:#5c6670;padding-top:20px;">${PASTE_LINK[language]}<br>${escape(action.url)}</td></tr>`
    : ''
}`),
    text: `${[heading, first, ...(quoted === undefined ? [] : [quoted]), ...(action ? [action.url] : []), ...rest].join('\n\n')}\n`,
  };
}

const WRITTEN_BY: Readonly<Record<MailLanguage, (store: string, brand: string) => string>> = {
  en: (store, brand) => `The store “${store}” wrote this email. ${brand} sent it for the store and never asks for a password by email.`,
  fr: (store, brand) => `La boutique « ${store} » a écrit cet e-mail. ${brand} l’a envoyé pour elle et ne demande jamais de mot de passe par e-mail.`,
};

/** How each part of a store's own message looks. Mail programs drop a stylesheet, so it stands on the parts. */
const PART_STYLE: Readonly<Record<string, string>> = {
  h1: 'margin:0 0 12px;font-size:20px;line-height:28px;font-weight:700;',
  h2: 'margin:0 0 12px;font-size:20px;line-height:28px;font-weight:700;',
  h3: 'margin:0 0 12px;font-size:16px;line-height:24px;font-weight:700;',
  p: 'margin:0 0 16px;',
  blockquote: 'margin:0 0 24px;border-left:3px solid #d0d5da;padding-left:12px;',
  img: 'max-width:100%;',
};

/**
 * A message whose words a store wrote.
 *
 * `clean` has been through the platform's sanitiser: only tags it writes itself
 * are in it, with every `>` in an attribute escaped. A link that is a paragraph
 * by itself is drawn as the button.
 *
 * Only for an address its holder has confirmed; whoever sends it sees to that.
 * It goes out from the platform's address all the same, so it stands under the
 * store's name and not the platform's, and ends in a line the store cannot
 * change that says who wrote it.
 */
export function ownWordsTemplate(input: {
  language: MailLanguage;
  brand: string;
  storeName: string;
  subject: string;
  clean: string;
  text: string;
}): MailTemplate {
  const writer = WRITTEN_BY[input.language](headerText(input.storeName), input.brand);
  const styled = input.clean
    // slow-pattern: the sanitiser closed every tag it left and wrote other angle brackets as entities.
    .replace(/<(h[123]|p|blockquote|img)( [^>]*)?>/g, (whole, tag: string, rest = '') =>
      / style="/.test(rest)
        ? whole.replace(' style="', ` style="${PART_STYLE[tag]}`)
        : `<${tag}${rest} style="${PART_STYLE[tag]}">`)
    .replace(/(<p style="[^"]*">)<a (href="[^"]*")[^>]*>([^<]*)<\/a><\/p>/g, `$1<a $2 style="${BUTTON}">$3</a></p>`);
  return {
    subject: headerText(input.subject),
    html: framed(input.language, headerText(input.storeName),
      `<tr><td style="font-size:14px;line-height:22px;overflow-wrap:anywhere;">${styled}</td></tr>
<tr><td style="font-size:12px;line-height:18px;color:#5c6670;padding-top:20px;border-top:1px solid #d0d5da;">${escape(writer)}</td></tr>`),
    text: `${input.text}\n\n--\n${writer}\n`,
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
      paragraphs: [
        `Confirm this address so we know we can reach you. The link works for ${hours} hours.`,
        'If you did not sign up, ignore this email: the address stays unconfirmed.',
      ],
      action: { label: 'Confirm email', url },
    },
    fr: {
      subject: `Confirmez votre adresse e-mail pour ${brand}`,
      heading: 'Confirmez votre adresse e-mail',
      paragraphs: [
        `Confirmez cette adresse pour que nous sachions que nous pouvons vous joindre. Le lien est valable ${hours} heures.`,
        'Si vous ne vous êtes pas inscrit, ignorez cet e-mail : l’adresse restera non confirmée.',
      ],
      action: { label: 'Confirmer l’adresse', url },
    },
  };
  return compose(input.language, brand, wording[input.language]);
}

/**
 * Asks the holder of an address whether a store may write there in its own words.
 *
 * Goes to somebody who may never have heard of the store, so the only free text
 * is its name, short and on one line, and it says what following the link does.
 */
export function storeEmailTemplate(input: {
  language: MailLanguage;
  brand: string;
  storeName: string;
  url: string;
  expiresInHours: number;
}): MailTemplate {
  const { brand, url, expiresInHours: hours } = input;
  const store = headerText(input.storeName, 80);
  const wording: Record<MailLanguage, Wording> = {
    en: {
      subject: `Confirm the email address of the store ${store}`,
      heading: 'Confirm this address for a store',
      paragraphs: [
        `The store “${store}” on ${brand} gave this address as its own. Confirm it to let the store send here what its visitors write, and emails in its own words. The link works for ${hours} hours.`,
        'If this is not your store, ignore this email: the address stays unconfirmed.',
      ],
      action: { label: 'Confirm the address', url },
    },
    fr: {
      subject: `Confirmez l’adresse e-mail de la boutique ${store}`,
      heading: 'Confirmez cette adresse pour une boutique',
      paragraphs: [
        `La boutique « ${store} » sur ${brand} a indiqué cette adresse comme la sienne. Confirmez-la pour permettre à la boutique d’y envoyer ce que ses visiteurs écrivent, et des e-mails écrits par elle. Le lien est valable ${hours} heures.`,
        'Si ce n’est pas votre boutique, ignorez cet e-mail : l’adresse restera non confirmée.',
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

/** What somebody gets when their password was changed in the account settings. */
export function passwordChangedTemplate(input: { language: MailLanguage; brand: string; url: string }): MailTemplate {
  const { brand, url } = input;
  const wording: Record<MailLanguage, Wording> = {
    en: {
      subject: `Your ${brand} password was changed`,
      heading: 'Your password was changed',
      paragraphs: [
        'The password of your account was changed in the account settings. Every other device was signed out.',
        'If it was you, there is nothing to do.',
        'If it was not you, somebody knows your password: set a new one now. That signs them out.',
      ],
      action: { label: 'Set a new password', url },
    },
    fr: {
      subject: `Votre mot de passe ${brand} a été modifié`,
      heading: 'Votre mot de passe a été modifié',
      paragraphs: [
        'Le mot de passe de votre compte a été modifié dans les paramètres du compte. Tous les autres appareils ont été déconnectés.',
        'Si c’était vous, vous n’avez rien à faire.',
        'Si ce n’était pas vous, quelqu’un connaît votre mot de passe : choisissez-en un nouveau maintenant. Cette personne sera déconnectée.',
      ],
      action: { label: 'Choisir un nouveau mot de passe', url },
    },
  };
  return compose(input.language, brand, wording[input.language]);
}

/** What somebody gets when wrong two-step codes keep coming after their right password. */
export function codeGuessesTemplate(input: { language: MailLanguage; brand: string; url: string }): MailTemplate {
  const { brand, url } = input;
  const wording: Record<MailLanguage, Wording> = {
    en: {
      subject: `Wrong two-step codes for your ${brand} account`,
      heading: 'Somebody is entering wrong codes',
      paragraphs: [
        'Somebody entered your password and then several wrong two-step codes. Nobody got in with them. Codes from your app now have to wait after each wrong one.',
        'If it was not you, somebody knows your password: set a new one now.',
        'If it was you, sign in with a recovery code, or wait as long as the sign-in page says. A new password ends the wait as well.',
      ],
      action: { label: 'Set a new password', url },
    },
    fr: {
      subject: `Codes de validation erronés pour votre compte ${brand}`,
      heading: 'Quelqu’un saisit des codes erronés',
      paragraphs: [
        'Quelqu’un a saisi votre mot de passe, puis plusieurs codes de validation erronés. Aucun n’a ouvert votre compte. Après chaque code erroné, il faut désormais attendre avant d’en saisir un autre.',
        'Si ce n’était pas vous, quelqu’un connaît votre mot de passe : choisissez-en un nouveau maintenant.',
        'Si c’était vous, connectez-vous avec un code de récupération ou attendez le temps indiqué sur la page de connexion. Un nouveau mot de passe met aussi fin à l’attente.',
      ],
      action: { label: 'Choisir un nouveau mot de passe', url },
    },
  };
  return compose(input.language, brand, wording[input.language]);
}

/**
 * What a store's contact address gets when a visitor writes to it.
 *
 * The subject holds the time and never the visitor: mail programs put messages
 * with one subject into one conversation, and a subject is what gets logged.
 */
export function contactMessageTemplate(input: {
  language: MailLanguage;
  brand: string;
  url: string;
  storeName: string;
  /** Already written for the store's clock. */
  receivedAt: string;
  from: { readonly name: string | null; readonly email: string };
  /** Whether answering this email reaches the visitor. */
  canReply: boolean;
  /** The page it was sent from, when known. */
  page: string | null;
  body: string;
}): MailTemplate {
  const { brand, url, page, receivedAt } = input;
  const store = headerText(input.storeName, 80);
  const name = headerText(input.from.name ?? '', 80);
  const email = headerText(input.from.email, 254);
  const wording: Record<MailLanguage, Wording> = {
    en: {
      subject: `New message for ${store}, ${receivedAt}`,
      heading: `New message for ${store}`,
      paragraphs: [
        `From: ${name ? `${name} (${email})` : email}`,
        ...(page ? [`Sent from the page ${headerText(page)}`] : []),
        input.canReply ? 'To answer, reply to this email.' : 'To answer, write to the address above.',
      ],
      quoted: input.body,
      action: { label: 'Open the message', url },
    },
    fr: {
      subject: `Nouveau message pour ${store}, ${receivedAt}`,
      heading: `Nouveau message pour ${store}`,
      paragraphs: [
        `De : ${name ? `${name} (${email})` : email}`,
        ...(page ? [`Envoyé depuis la page ${headerText(page)}`] : []),
        input.canReply
          ? 'Pour répondre au visiteur, répondez à cet e-mail.'
          : 'Pour répondre au visiteur, écrivez à l’adresse ci-dessus.',
      ],
      quoted: input.body,
      action: { label: 'Ouvrir le message', url },
    },
  };
  return compose(input.language, brand, wording[input.language]);
}

/**
 * For an address nobody has confirmed: whoever reads it may never have heard of
 * the store. So it holds nothing a visitor typed, neither words, name nor
 * address, and answering it reaches nobody but us.
 */
export function contactWaitingTemplate(input: {
  language: MailLanguage;
  brand: string;
  url: string;
  storeName: string;
  receivedAt: string;
}): MailTemplate {
  const { brand, url, receivedAt } = input;
  const store = headerText(input.storeName, 80);
  const wording: Record<MailLanguage, Wording> = {
    en: {
      subject: `New message for ${store}, ${receivedAt}`,
      heading: `A message is waiting for ${store}`,
      paragraphs: [
        'A visitor wrote to the store. Sign in to read the message.',
        'What visitors write is not emailed to this address, because nobody has confirmed it yet. A store’s address is confirmed in its settings, under Notifications, and your own in your account.',
        `If you do not know this store, ignore this email. ${brand} sent it because the store gave this address as its own.`,
      ],
      action: { label: 'Open the message', url },
    },
    fr: {
      subject: `Nouveau message pour ${store}, ${receivedAt}`,
      heading: `Un message attend ${store}`,
      paragraphs: [
        'Un visiteur a écrit à la boutique. Connectez-vous pour lire le message.',
        'Ce que les visiteurs écrivent n’est pas envoyé à cette adresse, car personne ne l’a encore confirmée. L’adresse d’une boutique se confirme dans ses réglages, sous Notifications, et la vôtre dans votre compte.',
        `Si vous ne connaissez pas cette boutique, ignorez cet e-mail. ${brand} l’a envoyé parce que la boutique a indiqué cette adresse comme la sienne.`,
      ],
      action: { label: 'Ouvrir le message', url },
    },
  };
  return compose(input.language, brand, wording[input.language]);
}

/** Sent once when messages come too fast to email each one. It quotes none of them. */
export function contactFloodTemplate(input: {
  language: MailLanguage;
  brand: string;
  url: string;
  storeName: string;
  receivedAt: string;
  /** How many an hour are emailed one by one. */
  limit: number;
}): MailTemplate {
  const { brand, url, limit, receivedAt } = input;
  const store = headerText(input.storeName, 80);
  const wording: Record<MailLanguage, Wording> = {
    en: {
      subject: `Many messages for ${store}, ${receivedAt}`,
      heading: `Many messages for ${store}`,
      paragraphs: [
        `We email at most ${limit} messages one by one within an hour, and that number is reached. Every message is kept in your admin.`,
        'These emails start again when fewer messages arrive.',
      ],
      action: { label: 'Open messages', url },
    },
    fr: {
      subject: `Beaucoup de messages pour ${store}, ${receivedAt}`,
      heading: `Beaucoup de messages pour ${store}`,
      paragraphs: [
        `Nous envoyons au plus ${limit} messages un par un en une heure, et ce nombre est atteint. Tous les messages sont conservés dans votre administration.`,
        'Ces e-mails reprendront quand les messages seront moins nombreux.',
      ],
      action: { label: 'Ouvrir les messages', url },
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
