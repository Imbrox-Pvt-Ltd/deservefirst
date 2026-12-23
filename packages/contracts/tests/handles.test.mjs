/**
 * Contracts · tests/handles.test.mjs
 * The address a title becomes, in Latin and in every other script.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { freeHandle, handleFrom, isContentTypeAddress, mixesScripts, typeAddressFrom } from '../dist/index.js';

const bytes = (text) => Buffer.byteLength(text);

/** The rule as it was, kept here to compare with: an address nobody asked to change must not. */
const MAP = { ø: 'o', Ø: 'o', đ: 'd', Đ: 'd', ð: 'd', Ð: 'd', ł: 'l', Ł: 'l', æ: 'ae', Æ: 'ae', œ: 'oe', Œ: 'oe', ß: 'ss', ẞ: 'ss', þ: 'th', Þ: 'th', ı: 'i', İ: 'i' };
const before = (text) =>
  text.replace(/[øØđĐðÐłŁæÆœŒßẞþÞıİ]/g, (char) => MAP[char]).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 255);

test('Latin text gets exactly the address it always got', () => {
  for (const [title, handle] of [
    ['Straße nach İstanbul, ırmak', 'strasse-nach-istanbul-irmak'], ['Ærø & Bløde Æbler', 'aero-blode-aebler'],
    ['¡Mañana! El niño', 'manana-el-nino'], ['Phở Hà Nội — Đặc biệt', 'pho-ha-noi-dac-biet'], ['Hawaiʻi 5 µm', 'hawai-i-5-m'],
  ]) assert.equal(handleFrom(title), handle);

  const signs = [];
  for (let code = 0x20; code < 0x1ffff; code += 1) {
    if (code >= 0xd800 && code < 0xe000) continue;
    const char = String.fromCodePoint(code);
    if (!/[\p{Script=Latin}\p{P}\p{S}\p{Z}\p{Cf}\p{No}\u0300-\u036f\u02b0-\u02ff]/u.test(char)) continue;
    // A sign made of another script's letters, such as a circled 東, belongs to that script.
    if (char !== 'µ' && char !== '\u2126' && /(?!\p{Script=Latin})[\p{L}]/u.test(char.normalize('NFKD').replace(/[\u02b0-\u02ff]/g, ''))) continue;
    signs.push(char);
  }
  assert.ok(signs.length > 9_000);
  let seed = 7;
  const next = (below) => (seed = (seed * 48_271) % 2_147_483_647) % below;
  const compare = (title) => assert.equal(handleFrom(title), before(title), JSON.stringify(title));
  for (const sign of signs) { compare(sign); compare(`Ab${sign}cd ${sign}`); }
  for (let round = 0; round < 20_000; round += 1) {
    compare(Array.from({ length: 1 + next(40) }, () => (next(10) < 6 ? String.fromCharCode(97 + next(26)) : signs[next(signs.length)])).join(''));
  }
  compare('é'.repeat(300));
  compare(`${'a'.repeat(254)} b`);
});

test('letters of other scripts stay, with their vowel signs', () => {
  for (const [title, handle] of [
    ['日本語のタイトル', '日本語のタイトル'], ['ラーメン・東京 Guide', 'ラーメン-東京-guide'], ['ｶﾞｲﾄﾞ', 'ガイド'],
    ['Новости: Ёлка и йод', 'новости-ёлка-и-йод'], ['ΟΔΟΣ ΆΝΟΙΞΗΣ', 'οδος-άνοιξης'], ['роса', 'роса'],
    ['हिन्दी में समाचार', 'हिन्दी-में-समाचार'], ['น้ำ', 'น้ำ'], ['한국어', '한국어'], ['مقالة ٣', 'مقالة-٣'], ['كِتَاب', 'كِتَاب'],
  ]) {
    assert.equal(handleFrom(title), handle);
    assert.equal(handleFrom(title.normalize('NFD')), handle, `${title} in parts`);
    assert.equal(handleFrom(handle), handle, `${handle} again`);
  }
});

test('what cannot be seen parts no word and stays in none', () => {
  assert.equal(handleFrom('می\u200cخواهم'), 'میخواهم');
  assert.equal(handleFrom('शक्\u200dति'), 'शक्ति');
  assert.equal(handleFrom('\u202eново\u2066сти\u2069\ufeff'), 'новости');
  assert.equal(handleFrom('\u3164\u115f'), '');
  assert.equal(handleFrom('🎉 !?'), '');
});

test('the limit counts bytes, and never cuts a letter from its sign', () => {
  const long = handleFrom('कि'.repeat(200));
  assert.ok(bytes(long) <= 255 && long.length % 2 === 0);
  const taken = new Set([long]);
  for (let copy = 0; copy < 12; copy += 1) {
    const free = freeHandle(long, taken);
    assert.ok(bytes(free) <= 255 && !taken.has(free) && !/^\p{M}|-\p{M}/u.test(free));
    taken.add(free);
  }
  assert.equal(freeHandle('news', new Set(['news', 'news-2'])), 'news-3');
});

test('a type’s address follows the same rule', () => {
  assert.equal(typeAddressFrom('Recettes d’été'), 'recettes-d-ete');
  assert.ok(isContentTypeAddress('рецепты') && isContentTypeAddress('faq-2'));
  for (const wrong of ['', 'Рецепты', 'a--b', '-a', 'été', 'か\u3099', 'a/b', 'a b', 'あ'.repeat(34), 'a'.repeat(101)]) {
    assert.ok(!isContentTypeAddress(wrong), wrong);
  }
});

test('Latin beside look-alike letters in one word is noticed, and usual mixtures are not', () => {
  assert.ok(mixesScripts('pоса'));
  assert.ok(!mixesScripts('роса') && !mixesScripts('iphoneの使い方') && !mixesScripts('news-новости'));
});
