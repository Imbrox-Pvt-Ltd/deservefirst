/**
 * Auth · domain/messages.ts
 * Rule violations, said the way a person would say them.
 *
 * The rules are written for the code that enforces them: a field and a fragment
 * — `('email', 'is not a valid address')` — which the error joins into
 * "email: is not a valid address". That string reached a login screen, and it
 * reads as a stack trace rather than as help: it names an internal field, it is
 * not a sentence, and it does not say what to do.
 *
 * So the fragment stays the rule's business and this is the sentence. Kept
 * beside the rules rather than in the transport, because the two have to be
 * changed together — a new rule with no sentence here falls back to something
 * generic, which is safe but unhelpful, and a sentence for a rule that no
 * longer exists is dead weight a reader cannot tell from live text.
 * Layer: domain.
 */

/**
 * Keyed `field:detail`, matching how the rules are declared.
 *
 * Every sentence says what to do rather than what went wrong. "is not a valid
 * address" describes the input; "Enter a valid email address" describes the
 * next action, and the next action is the only thing the reader wants.
 */
const SENTENCES: Readonly<Record<string, string>> = {
  'email:is not a valid address': 'Enter a valid email address.',
  'email:is already registered': 'That email already has an account. Log in instead.',
  'password:is too short': 'Your password must be at least 8 characters.',
  'handle:is reserved': 'That store address is not available. Try another.',
  'handle:is not a valid store handle':
    'Store addresses can use lowercase letters, numbers and hyphens.',
  /**
   * Asking a merchant for access, by the address their shop answers on.
   *
   * Says what to check rather than confirming whether that address exists —
   * the storefront already answers that question to anybody, but there is no
   * reason for this endpoint to become a second way to ask it.
   */
  'storeHandle:no store answers to that address':
    'No store found at that address. Check it with the merchant and try again.',
  'storeHandle:a store handle or id is required':
    'Enter the store address the merchant gave you.',

  /**
   * Business entities — the legal companies an organisation trades as.
   *
   * Written as sentences here rather than shown raw, like every rule above:
   * the fallback deliberately refuses to leak the fragment, so a rule with no
   * entry reads as "that value is not accepted" until somebody writes one.
   */
  'name:is required — it is the company that invoices customers':
    'Give the company a name — it is what appears on invoices.',
  'name:is too long for the field it is stored in':
    'That company name is too long. Shorten it and try again.',
  'countryCode:is not a country this install offers':
    'Choose the country the company is registered in.',
};

/**
 * A sentence for a rule violation, or a safe generic one.
 *
 * The fallback deliberately does NOT include the raw detail. An unmapped rule
 * is a gap in this table, and leaking the fragment to paper over it is exactly
 * the behaviour being removed — it would put "is not a valid address" back on
 * the screen the moment somebody added a rule and forgot the sentence.
 */
export function sentenceFor(field: string, detail: string): string {
  const exact = SENTENCES[`${field}:${detail}`];
  if (exact) return exact;

  /**
   * Password policy problems arrive joined with "; " from the policy checker,
   * so they never match a key. They are already written for a reader, and they
   * are the one case where the detail is worth showing.
   */
  if (field === 'password') return `Password: ${detail}.`;

  return 'That value is not accepted. Check it and try again.';
}

/** The same sentences in the admin's catalogue, by the rule they answer. */
const REASONS: Readonly<Record<string, string>> = {
  'email:is not a valid address': 'identity.error.email',
  'email:is already registered': 'identity.error.emailTaken',
  'storeHandle:no store answers to that address': 'identity.error.noSuchStore',
  'storeHandle:a store handle or id is required': 'identity.error.storeAddress',
  'name:is required': 'content.error.nameRequired',
  'name:is required — it is the company that invoices customers': 'identity.error.companyName',
  'name:is too long for the field it is stored in': 'identity.error.companyNameTooLong',
  'countryCode:is not a country this install offers': 'identity.error.companyCountry',
};

/** The catalogue key for a rule violation. Always one, like the sentence. */
export function reasonFor(field: string, detail: string): string {
  const exact = REASONS[`${field}:${detail}`];
  if (exact) return exact;
  if (field === 'password') return 'identity.error.password';
  if (field === 'handle') {
    return /is already taken$|is reserved/.test(detail)
      ? 'identity.error.handleTaken'
      : 'identity.error.handle';
  }
  return 'identity.error.value';
}
