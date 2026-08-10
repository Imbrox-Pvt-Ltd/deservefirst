/**
 * Gift cards · application/index.ts
 * Issuing a card, adjusting it, and spending it.
 *
 * The shape to notice is `issue`: it is the ONLY thing in the platform that
 * ever returns a gift card code, and it returns it once. Everything after that
 * — the list, the detail, the API, an export — works from `lastFour`, because
 * the code is not stored and cannot be recovered. A merchant who loses it
 * issues another card; the alternative is a column that turns a database backup
 * into a wallet.
 * Layer: application.
 */

import {
  adjustedBalance,
  assertIssuable,
  generateCode,
  GiftCardRuleError,
  hashCode,
  lastFourOf,
  spend,
  statusFor,
  type GiftCard,
  type GiftCardStatus,
  type Redemption,
} from '../domain';

export interface GiftCardPorts {
  newId(): string;
  now(): Date;
  list(): Promise<readonly GiftCard[]>;
  find(id: string): Promise<GiftCard | null>;
  findByHash(codeHash: string): Promise<GiftCard | null>;
  insert(card: GiftCard): Promise<void>;
  update(card: GiftCard): Promise<void>;
  /**
   * Takes an amount off a balance in one statement, reporting whether there was
   * enough to take. Separate from `update` for the reason the discount's
   * redemption count is: a read-modify-write lets two checkouts spend the same
   * last £10.
   */
  deduct(id: string, amountMinor: number): Promise<boolean>;
  /** Puts an amount back when the order it was taken for never came to exist. */
  refund(id: string, amountMinor: number): Promise<void>;
}

/** A card, plus the code — returned only by `issue`, and only once. */
export interface IssuedGiftCard {
  readonly card: GiftCard;
  /**
   * The full code, in the clear, for this one response. It is not stored and
   * this is the only moment the platform can show it.
   */
  readonly code: string;
}

export class GiftCardService {
  constructor(private readonly ports: GiftCardPorts) {}

  async list(): Promise<readonly GiftCard[]> {
    return this.ports.list();
  }

  async get(id: string): Promise<GiftCard> {
    const card = await this.ports.find(id);
    if (!card) throw new GiftCardRuleError('id', 'That gift card does not exist in this store.');
    return card;
  }

  /**
   * Issues a card and hands back its code, once.
   *
   * The code is generated here rather than accepted from the caller. A
   * merchant-chosen code would be guessable by anybody who saw the pattern, and
   * a gift card is spendable by whoever guesses it.
   */
  async issue(input: {
    initialBalanceMinor: number;
    currency: string;
    expiresAt: Date | null;
    customerId: string | null;
    note: string | null;
  }): Promise<IssuedGiftCard> {
    assertIssuable(input);

    /**
     * A collision would mean two cards answering to one code — one customer
     * spending another's balance. Astronomically unlikely at 32^16, and cheap
     * to rule out, so it is ruled out rather than reasoned about.
     */
    let code = generateCode();
    for (let attempt = 0; attempt < 5 && (await this.ports.findByHash(hashCode(code))); attempt += 1) {
      code = generateCode();
    }
    if (await this.ports.findByHash(hashCode(code))) {
      throw new GiftCardRuleError('code', 'Could not issue a unique code. Please try again.');
    }

    const card: GiftCard = {
      id: this.ports.newId(),
      lastFour: lastFourOf(code),
      codeHash: hashCode(code),
      initialBalanceMinor: input.initialBalanceMinor,
      balanceMinor: input.initialBalanceMinor,
      currency: input.currency.trim().toUpperCase(),
      status: 'active',
      expiresAt: input.expiresAt,
      customerId: input.customerId,
      note: input.note,
      version: 1,
    };

    await this.ports.insert(card);
    return { card, code };
  }

  /** Turning a card off, or back on. Never a way to change its balance. */
  async setDisabled(id: string, disabled: boolean): Promise<GiftCard> {
    const card = await this.get(id);
    const next: GiftCard = {
      ...card,
      // Back on returns to whatever the balance says, rather than to `active`
      // — a re-enabled empty card is `used`, not spendable.
      status: disabled ? 'disabled' : statusFor({ status: 'active', balanceMinor: card.balanceMinor }),
      version: card.version + 1,
    };
    await this.ports.update(next);
    return next;
  }

  /**
   * A merchant correcting a balance by hand.
   *
   * Bounded at zero and at the card's face value by the domain — the second
   * bound is the one that matters, because raising a balance past what was paid
   * for is issuing money.
   */
  async adjustBalance(id: string, balanceMinor: number): Promise<GiftCard> {
    const card = await this.get(id);
    const balance = adjustedBalance(card, balanceMinor);

    const next: GiftCard = {
      ...card,
      balanceMinor: balance,
      status: statusFor({ status: card.status, balanceMinor: balance }),
      version: card.version + 1,
    };
    await this.ports.update(next);
    return next;
  }

  /**
   * What a code would pay towards an amount due — asked when a shopper types it.
   *
   * Nothing is deducted here. A quote is not a spend, and a card whose balance
   * dropped because somebody typed the code into a checkout they abandoned
   * would be a support call nobody could explain.
   */
  async quote(input: {
    code: string;
    amountDueMinor: number;
    currency: string;
  }): Promise<Redemption & { cardId?: string; lastFour?: string }> {
    const card = await this.ports.findByHash(hashCode(input.code));
    if (!card) {
      /**
       * A card nobody can find, and that is all this says.
       *
       * It deliberately does NOT name the store. The lookup is by hash within
       * the tenant, so a code belonging to another shop is simply not found
       * here — and telling a shopper "that card is for a different store" would
       * confirm the card exists to anybody holding a stolen code.
       *
       * A disabled card answers differently ("turned off"), which is a real
       * distinction rather than an oversight: somebody holding a genuine card
       * that a merchant switched off needs to be told that, and enumerating
       * 32^16 codes to discover it is not a threat worth degrading the answer
       * for.
       */
      return { ok: false, why: 'not_valid', reason: 'That gift card code is not valid.' };
    }

    const result = spend(card, {
      amountDueMinor: input.amountDueMinor,
      currency: input.currency,
      at: this.ports.now(),
    });

    return result.ok ? { ...result, cardId: card.id, lastFour: card.lastFour } : result;
  }

  /**
   * Takes the money. Called when an order is PLACED, never when a code is typed.
   *
   * `false` means the balance moved between the quote and the order — somebody
   * else spent it, or the same customer did in another tab. The caller must not
   * proceed as though the card had paid.
   */
  async redeem(cardId: string, amountMinor: number): Promise<boolean> {
    return this.ports.deduct(cardId, amountMinor);
  }

  /** Puts a redemption back when the order it paid for was never written. */
  async refund(cardId: string, amountMinor: number): Promise<void> {
    await this.ports.refund(cardId, amountMinor);
  }
}

export type { GiftCard, GiftCardStatus };
