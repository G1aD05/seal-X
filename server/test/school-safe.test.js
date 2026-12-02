'use strict';
const test = require('node:test');
const assert = require('node:assert');
const ss = require('../school-safe');

const on = (words = []) => ({ schoolSafe: { enabled: true, words, changedBy: null, changedAt: 0 } });
const off = () => ({ schoolSafe: { enabled: false, words: [], changedBy: null, changedAt: 0 } });

test('nothing is filtered while the mode is off', () => {
  assert.equal(ss.textBlocked(off(), 'what the fuck'), false);
  assert.equal(ss.nameBlocked(off(), 'fuck_you'), false);
});

test('blocks profanity in chat, including common tricks', () => {
  for (const t of ['fuck you', 'F U C K', 'what the f.u.c.k', 'sh1t', 'fuuuuck', 'fuckyou', 'a s s hole', 'kill yourself', 'Dicks']) {
    assert.equal(ss.textBlocked(on(), t), true, t);
  }
});

test('leaves ordinary words alone', () => {
  for (const t of ['class', 'assignment', 'Scunthorpe', 'shell', 'passage', 'bass guitar', 'cocktail', 'therapist', 'as soon as possible', 'a b c d']) {
    assert.equal(ss.textBlocked(on(), t), false, t);
  }
});

test('custom words are blocked and matched as whole words with endings', () => {
  assert.equal(ss.textBlocked(on(['banana']), 'I like Bananas'), true);
  assert.equal(ss.textBlocked(on(['banana']), 'bananarama'), false);
  assert.equal(ss.nameBlocked(on(['banana']), 'bananarama'), true);
});

test('usernames: strong words anywhere, short words only as a whole part', () => {
  for (const n of ['fuck_you', 'xXshitXx', 'p0rnking', 'the-ass', 'Nazi_Guy']) assert.equal(ss.nameBlocked(on(), n), true, n);
  for (const n of ['classy', 'bassman', 'Hancock', 'Essex', 'assassin', 'SealFan', 'Dickinson']) assert.equal(ss.nameBlocked(on(), n), false, n);
});

test('custom words are validated', () => {
  assert.equal(ss.cleanCustomWord('x').error !== undefined, true);
  assert.equal(ss.cleanCustomWord('no!!').error !== undefined, true);
  assert.equal(ss.cleanCustomWord('  Pine  Apple ').word, 'pine apple');
});
