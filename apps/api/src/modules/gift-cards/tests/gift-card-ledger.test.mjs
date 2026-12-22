/**
 * Gift cards · tests/gift-card-ledger.test.mjs
 * Two partial spends, then the balance and the status the journal implies.
 *
 * A balance column can be overwritten. A journal cannot hide a spend: each
 * movement posts a debit and a credit, and the liability those lines reconstruct
 * is what the card is still worth. Status is read from that remaining figure
 * AFTER the deduction, so a partial spend leaves the card active and an
 * emptying spend marks it used.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { GiftCardService } from '../../../../dist/modules/gift-cards/application/index.js';
import {
  entryBalances,
  hashCode,
  journalAdjust,
  journalIssue,
  journalRedeem,
  journalRefund,
  liabilityBalance,
  spend,
  statusAfterDeduction,
  statusFor,
} from '../../../../dist/modules/gift-cards/domain/index.js';

const AT = new Date('2026-08-14T12:00:00Z');

/**
 * An in-memory store that spends the way the repository does: deduct first,
 * then derive status from what remains, then post the journal pair.
 *
 * The falsify path is the same store with `deriveStatusBeforeDeduct` set: status
 * is decided from the balance the card held BEFORE the money moved, which is
 * the defect the charter rejects.
 */
function memoryPorts({ deriveStatusBeforeDeduct = false } = {}) {
  const cards = new Map();
  const lines = [];
  let seq = 0;

  const post = (cardId, entry) => {
    assert.ok(entryBalances(entry), `${entry.kind} must debit what it credits`);
    for (const item of entry.lines) lines.push({ cardId, ...item, kind: entry.kind });
  };

  const liabilityOf = (cardId) =>
    liabilityBalance(lines.filter((item) => item.cardId === cardId));

  return {
    lines,
    liabilityOf,
    newId: () => `gc_${++seq}`,
    now: () => AT,
    list: async () => [...cards.values()],
    find: async (id) => cards.get(id) ?? null,
    findByHash: async (codeHash) => [...cards.values()].find((card) => card.codeHash === codeHash) ?? null,
    insert: async (card) => {
      cards.set(card.id, card);
      post(card.id, journalIssue(card.initialBalanceMinor));
    },
    update: async (card) => {
      const before = cards.get(card.id);
      cards.set(card.id, card);
      if (before && before.balanceMinor !== card.balanceMinor) {
        const entry = journalAdjust(before.balanceMinor, card.balanceMinor);
        if (entry) post(card.id, entry);
      }
    },
    deduct: async (id, amountMinor) => {
      const card = cards.get(id);
      if (!card || card.status === 'disabled' || card.balanceMinor < amountMinor) return false;

      if (deriveStatusBeforeDeduct) {
        // The defect: status from the balance the card still holds, before
        // this spend is applied. An emptying spend leaves `active`.
        cards.set(id, {
          ...card,
          status: statusFor({ status: card.status, balanceMinor: card.balanceMinor }),
          balanceMinor: card.balanceMinor - amountMinor,
        });
      } else {
        const remainingMinor = card.balanceMinor - amountMinor;
        cards.set(id, {
          ...card,
          balanceMinor: remainingMinor,
          status: statusAfterDeduction({ status: card.status, remainingMinor }),
        });
      }

      post(id, journalRedeem(amountMinor));
      return true;
    },
    refund: async (id, amountMinor) => {
      const card = cards.get(id);
      if (!card) return;
      const remainingMinor = card.balanceMinor + amountMinor;
      cards.set(id, {
        ...card,
        balanceMinor: remainingMinor,
        status: statusAfterDeduction({ status: card.status, remainingMinor }),
      });
      post(id, journalRefund(amountMinor));
    },
  };
}

test('each journal entry debits what it credits', () => {
  for (const entry of [
    journalIssue(5000),
    journalRedeem(1500),
    journalRefund(500),
    journalAdjust(5000, 4000),
    journalAdjust(4000, 4500),
  ]) {
    assert.ok(entryBalances(entry), entry.kind);
  }
  assert.equal(journalAdjust(2000, 2000), null);
});

test('issuing a card credits the liability for the face value', async () => {
  const ports = memoryPorts();
  const service = new GiftCardService(ports);
  const issued = await service.issue({
    initialBalanceMinor: 5000,
    currency: 'GBP',
    expiresAt: null,
    customerId: null,
    note: null,
  });

  assert.equal(issued.card.balanceMinor, 5000);
  assert.equal(issued.card.status, 'active');
  assert.equal(ports.liabilityOf(issued.card.id), 5000);
});

test('two partial spends leave the remaining balance, active status, and a matching journal', async () => {
  /**
   * The charter proof. A £50 card spent twice, neither spend emptying it:
   * after the first the shop still owes £35, after the second £20, and the
   * card is still spendable both times. The journal liability has to agree
   * with the cache, or the column is the only record and a lost update is
   * invisible.
   */
  const ports = memoryPorts();
  const service = new GiftCardService(ports);
  const issued = await service.issue({
    initialBalanceMinor: 5000,
    currency: 'GBP',
    expiresAt: null,
    customerId: null,
    note: null,
  });

  const first = spend(issued.card, { amountDueMinor: 1500, currency: 'GBP', at: AT });
  assert.equal(first.ok, true);
  assert.equal(first.amountMinor, 1500);
  assert.equal(await service.redeem(issued.card.id, first.amountMinor), true);

  const afterFirst = await service.get(issued.card.id);
  assert.equal(afterFirst.balanceMinor, 3500, 'first partial spend');
  assert.equal(afterFirst.status, 'active', 'a partial spend does not use the card up');
  assert.equal(ports.liabilityOf(issued.card.id), 3500, 'journal matches the cache after spend 1');

  const second = spend(afterFirst, { amountDueMinor: 1500, currency: 'GBP', at: AT });
  assert.equal(second.ok, true);
  assert.equal(await service.redeem(issued.card.id, second.amountMinor), true);

  const afterSecond = await service.get(issued.card.id);
  assert.equal(afterSecond.balanceMinor, 2000, 'second partial spend');
  assert.equal(afterSecond.status, 'active', 'still spendable after two partial spends');
  assert.equal(ports.liabilityOf(issued.card.id), 2000, 'journal matches the cache after spend 2');
  assert.equal(afterSecond.balanceMinor, ports.liabilityOf(issued.card.id));
});

test('status is derived AFTER the deduction, so emptying the card marks it used', async () => {
  const ports = memoryPorts();
  const service = new GiftCardService(ports);
  const issued = await service.issue({
    initialBalanceMinor: 2000,
    currency: 'GBP',
    expiresAt: null,
    customerId: null,
    note: null,
  });

  assert.equal(await service.redeem(issued.card.id, 1500), true);
  const partial = await service.get(issued.card.id);
  assert.equal(partial.balanceMinor, 500);
  assert.equal(partial.status, 'active');

  assert.equal(await service.redeem(issued.card.id, 500), true);
  const emptied = await service.get(issued.card.id);
  assert.equal(emptied.balanceMinor, 0);
  assert.equal(emptied.status, 'used', 'status follows the remaining balance, not the pre-spend one');
  assert.equal(ports.liabilityOf(issued.card.id), 0);
});

test('a quote is not a spend, so the journal does not move', async () => {
  const ports = memoryPorts();
  const service = new GiftCardService(ports);
  const issued = await service.issue({
    initialBalanceMinor: 5000,
    currency: 'GBP',
    expiresAt: null,
    customerId: null,
    note: null,
  });

  const quoted = await service.quote({
    code: issued.code,
    amountDueMinor: 1500,
    currency: 'GBP',
  });
  assert.equal(quoted.ok, true);
  assert.equal((await service.get(issued.card.id)).balanceMinor, 5000);
  assert.equal(ports.liabilityOf(issued.card.id), 5000);
  assert.equal(hashCode(issued.code), issued.card.codeHash);
});
