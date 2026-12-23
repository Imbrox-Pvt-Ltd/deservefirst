/**
 * Discounts · application/index.ts
 * Creating, changing and evaluating a discount code.
 * Layer: application.
 */

import {
  assertDiscountValid,
  evaluate,
  normaliseCode,
  normaliseCurrency,
  DiscountRuleError,
  type Discount,
  type DiscountKind,
  type DiscountStatus,
  type Evaluation,
} from '../domain';

export interface DiscountPorts {
  newId(): string;
  now(): Date;
  list(): Promise<readonly Discount[]>;
  find(id: string): Promise<Discount | null>;
  findByCode(code: string): Promise<Discount | null>;
  insert(discount: Discount): Promise<void>;
  update(discount: Discount): Promise<void>;
  /**
   * Counts one redemption, reporting whether there was one left to count.
   * Separate from `update` so it cannot be lost in a save.
   */
  countRedemption(id: string): Promise<boolean>;
  /** Gives a counted redemption back. */
  releaseRedemption(id: string): Promise<void>;
}

export class DiscountService {
  constructor(private readonly ports: DiscountPorts) {}

  async list(): Promise<readonly Discount[]> {
    return this.ports.list();
  }

  async get(id: string): Promise<Discount> {
    const discount = await this.ports.find(id);
    if (!discount) throw new DiscountRuleError('id', 'discount.rule.notFound');
    return discount;
  }

  async create(input: {
    code: string;
    kind: string;
    value: number;
    currency: string | null;
    startsAt: Date | null;
    endsAt: Date | null;
    minimumSubtotalMinor: number | null;
    usageLimit: number | null;
  }): Promise<Discount> {
    assertDiscountValid(input);
    const code = normaliseCode(input.code);

    /**
     * One code, one meaning.
     *
     * Checked before writing rather than relying on the unique index alone, so
     * the merchant gets a sentence naming the clash instead of a constraint
     * error — and because a second `SAVE10` is a support call nobody can answer.
     *
     * The code travels as a value so the sentence can name it. It is the
     * merchant's own string rather than anything this platform wrote, which is
     * what makes it safe to interpolate into either language (**B58-005**).
     */
    if (await this.ports.findByCode(code)) {
      throw new DiscountRuleError('code', 'discount.rule.codeTaken', { code });
    }

    const discount: Discount = {
      id: this.ports.newId(),
      code,
      kind: input.kind as DiscountKind,
      value: input.value,
      // Draft, so a code cannot be typed at a checkout the moment somebody
      // presses Save with the dates still wrong.
      status: 'draft',
      currency: input.kind === 'fixed' && input.currency ? normaliseCurrency(input.currency) : null,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      minimumSubtotalMinor: input.minimumSubtotalMinor,
      usageLimit: input.usageLimit,
      usageCount: 0,
      version: 1,
    };

    await this.ports.insert(discount);
    return discount;
  }

  /** Activating, pausing or retiring a code. */
  async setStatus(id: string, status: DiscountStatus): Promise<Discount> {
    const discount = await this.get(id);
    if (discount.status === status) return discount;

    if (status === 'active' && discount.endsAt && discount.endsAt <= this.ports.now()) {
      /**
       * The date it ended, as data. A merchant reading "that code ended
       * already" has to go and look; one reading the date knows whether the
       * fix is a new end date or a new code.
       */
      throw new DiscountRuleError('status', 'discount.rule.alreadyEnded', {
        ends: discount.endsAt.toISOString().slice(0, 10),
      });
    }

    const next = { ...discount, status, version: discount.version + 1 };
    await this.ports.update(next);
    return next;
  }

  /**
   * What a code takes off a basket, or why it does not.
   *
   * The whole reason this module is a product rather than a list: a checkout
   * asks this, and the answer changes a total.
   */
  async evaluateCode(input: {
    code: string;
    subtotalMinor: number;
    currency: string;
  }): Promise<Evaluation & { discountId?: string }> {
    const discount = await this.ports.findByCode(normaliseCode(input.code));
    if (!discount) {
      /**
       * The same answer for "no such code" and "archived", so the endpoint
       * cannot be used to find out which codes exist — now as a key rather
       * than a sentence (**B66-001**). Deliberately NOT split into two keys:
       * a distinguishable refusal is an oracle, however politely it is worded.
       */
      return { ok: false, reason: 'discount.notValid', params: {} };
    }

    const result = evaluate(discount, {
      subtotalMinor: input.subtotalMinor,
      currency: normaliseCurrency(input.currency),
      at: this.ports.now(),
    });

    /**
     * A code that EXISTS but is not active reads exactly like one that does
     * not exist (**B66-002**).
     *
     * The comment above has claimed since this method was written that missing
     * and archived share one answer. They did not: `findByCode` returns
     * archived and draft rows — deliberately, they are real records — so
     * `evaluate` answered `not active` for them and `not valid` for a code
     * nobody ever created. Two different sentences, which is all an oracle
     * needs: type codes at a checkout and learn which ones a shop has run.
     *
     * The hiding belongs HERE rather than in `evaluate`, because the two
     * callers are different. This one is handed a string a stranger typed. The
     * domain function is handed a record by somebody who already has it, and
     * telling them "this is archived" is the truth they asked for.
     */
    if (!result.ok && result.reason === 'discount.notActive') {
      return { ok: false, reason: 'discount.notValid', params: {} };
    }

    return result.ok ? { ...result, discountId: discount.id } : result;
  }

  /**
   * Called when an order is PLACED — never when a code is typed.
   *
   * `false` means the code was used up between the shopper being quoted and the
   * order being placed. The caller must not proceed at the discounted total.
   */
  async countRedemption(id: string): Promise<boolean> {
    return this.ports.countRedemption(id);
  }

  /** Gives back a redemption claimed for an order that was never written. */
  async releaseRedemption(id: string): Promise<void> {
    await this.ports.releaseRedemption(id);
  }
}
