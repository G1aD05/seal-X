'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lv = require('../lord-verity');

// Tiny stand-ins for server.js's tier checks.
const GOAT = new Set(['gina', 'sev']);          // Goat and Severity (isTier8 is true for both)
const ADMIN_PLUS = new Set(['alice', 'gina', 'sev', 'vera']); // already Administrator+ or higher
const isTier8 = u => GOAT.has(String(u).toLowerCase());
const isTier7 = u => ADMIN_PLUS.has(String(u).toLowerCase());

test('parsePopup needs a target and a message, and bounds the text', () => {
  assert.equal(lv.parsePopup({ text: 'hi' }).ok, false);               // no target
  assert.equal(lv.parsePopup({ username: 'bob', text: '   ' }).ok, false); // no message
  const p = lv.parsePopup({ username: ' bob ', title: '', text: 'x'.repeat(500) });
  assert.equal(p.ok, true);
  assert.equal(p.username, 'bob');
  assert.equal(p.title, 'Message');
  assert.equal(p.text.length, lv.TEXT_MAX);
  assert.equal(lv.parsePopup({ all: true, text: 'hello', title: 'Hey' }).all, true);
});

test('parseVerity accepts one user or everyone', () => {
  assert.equal(lv.parseVerity({}).ok, false);
  assert.equal(lv.parseVerity({ username: 'bob' }).all, false);
  assert.equal(lv.parseVerity({ all: true }).all, true);
});

test('Goat and Severity can never be targeted', () => {
  assert.equal(lv.canTarget(isTier8, 'Gina'), false);
  assert.equal(lv.canTarget(isTier8, 'SEV'), false);
  assert.equal(lv.canTarget(isTier8, 'bob'), true);
  assert.equal(lv.canTarget(isTier8, 'vera'), true); // another Lord Verity is allowed
});

test('send-to-everyone skips the sender, Goat and Severity', () => {
  const online = ['Bob', 'Vera', 'Gina', 'Sev', 'Ann'];
  assert.deepEqual(lv.broadcastRecipients(online, 'vera', isTier8), ['Bob', 'Ann']);
});

test('granting Administrator+ checks the account exists and does not already have it', () => {
  assert.equal(lv.grantCheck(null, isTier7).status, 404);
  assert.equal(lv.grantCheck({ username: 'Alice' }, isTier7).ok, false);
  assert.equal(lv.grantCheck({ username: 'Gina' }, isTier7).ok, false);
  assert.equal(lv.grantCheck({ username: 'Bob' }, isTier7).ok, true);
});

test('only in-app grants can be revoked', () => {
  const db = { administratorPlusAdmins: ['Bob'] };
  assert.equal(lv.isGrantedAdministratorPlus(db, 'bob'), true);
  assert.equal(lv.revokeCheck(db, 'BOB', isTier7).ok, true);
  assert.equal(lv.revokeCheck(db, 'alice', isTier7).status, 400); // owner-set
  assert.equal(lv.revokeCheck(db, 'zed', isTier7).status, 404);   // never had it
  assert.equal(lv.isGrantedAdministratorPlus({}, 'bob'), false);
  assert.deepEqual(lv.grantedList({}), []);
});

test('throttle blocks a quick repeat and reports the wait', () => {
  const t = lv.makeThrottle();
  assert.equal(t('a', 2000, 10000), 0);
  assert.equal(t('a', 2000, 10500), 2);  // 1.5s left, rounded up
  assert.equal(t('b', 2000, 10500), 0);  // other key is independent
  assert.equal(t('a', 2000, 12001), 0);
});
