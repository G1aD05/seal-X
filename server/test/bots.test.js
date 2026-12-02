'use strict';
const test = require('node:test');
const assert = require('node:assert');
const bots = require('../bots');

test('mentions are word-bounded and case-insensitive', () => {
  assert.ok(bots.mentionsBot('hey @Echo!', 'echo'));
  assert.ok(bots.mentionsBot('@echo', 'Echo'));
  assert.ok(!bots.mentionsBot('hey @echoes', 'echo'));
  assert.ok(!bots.mentionsBot('me@echo.com', 'echo'));
});

test('bot names: reserved and taken names count as bots', () => {
  const db = { chatBots: [{ name: 'Pirate', owner: 'a' }] };
  assert.ok(bots.isBotName(db, 'pirate'));
  assert.ok(bots.isBotName(db, 'Admin'));
  assert.ok(!bots.isBotName(db, 'someone'));
});

test('parseFields validates and clamps', () => {
  const c = bots.cfg();
  assert.ok(bots.parseFields({ name: 'a b', persona: 'x' }, c).error);
  assert.ok(bots.parseFields({ name: 'ok_bot', persona: '' }, c).error);
  assert.ok(bots.parseFields({ name: 'ok_bot', persona: 'x', model: 'nope' }, c).error);
  const f = bots.parseFields({ name: 'ok_bot', persona: 'x', temperature: 9, maxTokens: 99999 }, c).fields;
  assert.equal(f.temperature, 1.5);
  assert.equal(f.maxTokens, 400);
  assert.equal(f.model, c.defaultModel);
});

test('context maps the bot to assistant, merges turns, drops leading assistant', () => {
  const bot = { name: 'Echo', persona: 'p' };
  const db = { chat: [
    { roomId: 'r', username: 'Echo', text: 'old' },
    { roomId: 'r', username: 'a', text: 'one' },
    { roomId: 'r', username: 'b', text: 'two' },
    { roomId: 'r', username: 'Echo', text: 'reply' },
    { roomId: 'r', username: 'a', text: '@Echo hi' },
    { roomId: 'other', username: 'z', text: 'elsewhere' },
    { roomId: 'r', username: 'c', text: 'shadow', shadow: true }
  ] };
  const m = bots.buildContext(db, 'r', bot);
  assert.deepEqual(m.map(x => x.role), ['system', 'user', 'assistant', 'user']);
  assert.equal(m[1].content, 'a: one\nb: two');
  assert.match(m[0].content, /You are Echo/);
});
