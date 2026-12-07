'use strict';
// Lord Verity: a staff tier above Administrator+ and below Goat (and Severity).
//
//   * grant / revoke Administrator+ in-app (Administrator+ used to come from env/data files only)
//   * spawn a popup on a player's screen, or on every online player's screen
//   * spawn "Verity" on a player's screen, or on every online player's screen
//
// Popups and Verity can never be sent to Goat or Severity accounts (Goat is a superset check, so
// Severity is covered too). Both are dismissible on the client, rate-limited here, and audit-logged.
//
// Same split as tier7.js: pure helpers that take plain values (covered by test/lord-verity.test.js),
// and mount(app, deps), which registers the /api/lord-verity/* routes using pieces of server.js.

const crypto = require('crypto');

const TITLE_MAX = 60;
const TEXT_MAX = 200;
const POPUP_COOLDOWN_MS = 2 * 1000;      // between two single-target sends by the same Lord Verity
const BROADCAST_COOLDOWN_MS = 10 * 1000; // between two send-to-everyone sends by the same Lord Verity

function lower(s) { return String(s || '').toLowerCase(); }
function newId() { return crypto.randomBytes(6).toString('hex'); }
function cleanText(raw, max) { return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, max); }

/** db.administratorPlusAdmins, the in-app Administrator+ grants (created lazily, no migration). */
function grantedList(db) {
  if (!Array.isArray(db.administratorPlusAdmins)) db.administratorPlusAdmins = [];
  return db.administratorPlusAdmins;
}
function isGrantedAdministratorPlus(db, username) {
  const l = lower(username);
  return !!(db && Array.isArray(db.administratorPlusAdmins) && db.administratorPlusAdmins.some(u => lower(u) === l));
}

/** Who a popup / Verity is aimed at: { all: true } or { username }. */
function parseTarget(body) {
  const b = body || {};
  if (b.all === true || b.all === 'true') return { ok: true, all: true };
  const username = String(b.username || '').trim();
  if (!username) return { ok: false, error: 'Pick a username, or send it to everyone online.' };
  return { ok: true, all: false, username };
}

function parsePopup(body) {
  const t = parseTarget(body);
  if (!t.ok) return t;
  const text = cleanText(body && body.text, TEXT_MAX);
  if (!text) return { ok: false, error: 'Write the popup message.' };
  const title = cleanText(body && body.title, TITLE_MAX) || 'Message';
  return Object.assign({ ok: true, title, text }, t.all ? { all: true } : { all: false, username: t.username });
}

function parseVerity(body) {
  return parseTarget(body);
}

/** Goat (tier 8) and Severity (tier 9) can never be targeted. `isGoatOrAbove` is server.js's isTier8. */
function canTarget(isGoatOrAbove, username) {
  return !isGoatOrAbove(username);
}

/** The usernames a send-to-everyone reaches: online, not the sender, never Goat or Severity. */
function broadcastRecipients(onlineNames, sender, isGoatOrAbove) {
  const me = lower(sender);
  return onlineNames.filter(n => lower(n) !== me && canTarget(isGoatOrAbove, n));
}

/**
 * Whether `username` may be given Administrator+ right now. `isAdminPlus` is server.js's isTier7
 * (true for anyone who already has Administrator+ or higher, however they got it).
 */
function grantCheck(rec, isAdminPlus) {
  if (!rec) return { ok: false, status: 404, error: 'No account with that username exists.' };
  if (isAdminPlus(rec.username)) return { ok: false, status: 400, error: 'That account already has Administrator+ or higher.' };
  return { ok: true };
}

/** What a revoke can do: only in-app grants are removable here. */
function revokeCheck(db, username, isAdminPlus) {
  if (isGrantedAdministratorPlus(db, username)) return { ok: true };
  if (isAdminPlus(username)) {
    return { ok: false, status: 400, error: 'That Administrator+ is set by the site owner (env var / data file) or is a higher tier, so it can’t be revoked here.' };
  }
  return { ok: false, status: 404, error: 'That account was not granted Administrator+ here.' };
}

/** Simple per-key throttle. Returns the seconds left to wait, or 0 (and records the send). */
function makeThrottle() {
  const last = new Map();
  return function throttle(key, ms, now) {
    const wait = (last.get(key) || 0) + ms - now;
    if (wait > 0) return Math.ceil(wait / 1000);
    last.set(key, now);
    if (last.size > 500) for (const [k, t] of last) if (t < now - 10 * 60 * 1000) last.delete(k);
    return 0;
  };
}

function mount(app, deps) {
  const { readDB, writeDB, requireLordVerity, audit, addNotification, sendToUser, onlineNames, isTier7, isTier8, configuredAdministratorsPlus } = deps;
  const bad = (res, status, error) => res.status(status).json({ error });
  const throttle = makeThrottle();
  const findUser = (db, name) => db.users[lower(String(name || '').trim())] || null;
  const roleName = u => (isTier8(u) ? 'Goat/Severity' : 'Lord Verity');

  const listPayload = db => ({
    granted: grantedList(db),
    configured: (configuredAdministratorsPlus() || [])
  });

  /* ---- give / revoke Administrator+ ---- */
  app.get('/api/lord-verity/administrators-plus', requireLordVerity, (req, res) => {
    res.json(listPayload(readDB()));
  });
  app.post('/api/lord-verity/administrators-plus', requireLordVerity, (req, res) => {
    const db = readDB();
    const rec = findUser(db, req.body && req.body.username);
    const chk = grantCheck(rec, isTier7);
    if (!chk.ok) return bad(res, chk.status, chk.error);
    grantedList(db).push(rec.username);
    addNotification(rec, 'You were given Administrator+.');
    audit(db, req.session.user, 'grant-administrator-plus', rec.username, 'by ' + roleName(req.session.user));
    writeDB(db);
    sendToUser(rec.username, 'admin-notify', { kind: 'role', text: 'You were given Administrator+. Reload to see the new tools.' });
    res.status(201).json(listPayload(db));
  });
  app.delete('/api/lord-verity/administrators-plus/:username', requireLordVerity, (req, res) => {
    const db = readDB();
    const l = lower(req.params.username);
    const chk = revokeCheck(db, req.params.username, isTier7);
    if (!chk.ok) return bad(res, chk.status, chk.error);
    db.administratorPlusAdmins = grantedList(db).filter(u => lower(u) !== l);
    audit(db, req.session.user, 'revoke-administrator-plus', req.params.username, 'by ' + roleName(req.session.user));
    writeDB(db);
    sendToUser(req.params.username, 'admin-notify', { kind: 'role', text: 'Your Administrator+ access was removed.' });
    res.json(listPayload(db));
  });

  /* ---- popups and Verity on people's screens ---- */
  // One shared path: validates the target, applies the Goat/Severity rule, throttles, pushes, audits.
  function send(req, res, parsed, event, payloadFor, label) {
    const me = req.session.user;
    const now = Date.now();
    const db = readDB();
    if (parsed.all) {
      const wait = throttle(lower(me) + '|all', BROADCAST_COOLDOWN_MS, now);
      if (wait) return bad(res, 429, `Easy — wait ${wait}s before sending to everyone again.`);
      const recipients = broadcastRecipients(onlineNames(), me, isTier8);
      let delivered = 0;
      for (const name of recipients) if (sendToUser(name, event, payloadFor(me))) delivered++;
      audit(db, me, 'lord-verity-' + label, 'everyone online', `${delivered} online (Goat and Severity excluded)`);
      writeDB(db);
      return res.status(201).json({ ok: true, delivered });
    }
    const rec = findUser(db, parsed.username);
    if (!rec) return bad(res, 404, 'No account with that username exists.');
    if (!canTarget(isTier8, rec.username)) return bad(res, 403, 'Lord Verity can’t send this to Goat or Severity.');
    const wait = throttle(lower(me) + '|one', POPUP_COOLDOWN_MS, now);
    if (wait) return bad(res, 429, `Easy — wait ${wait}s before the next one.`);
    if (!sendToUser(rec.username, event, payloadFor(me))) return bad(res, 409, `${rec.username} isn’t online right now.`);
    audit(db, me, 'lord-verity-' + label, rec.username, '');
    writeDB(db);
    res.status(201).json({ ok: true, delivered: 1 });
  }

  app.post('/api/lord-verity/popup', requireLordVerity, (req, res) => {
    const p = parsePopup(req.body);
    if (!p.ok) return bad(res, 400, p.error);
    send(req, res, p, 'lord-verity', by => ({ kind: 'popup', id: newId(), title: p.title, text: p.text, by }), 'popup');
  });
  app.post('/api/lord-verity/verity', requireLordVerity, (req, res) => {
    const p = parseVerity(req.body);
    if (!p.ok) return bad(res, 400, p.error);
    send(req, res, p, 'lord-verity', by => ({ kind: 'verity', id: newId(), by }), 'verity');
  });

}

module.exports = {
  TITLE_MAX, TEXT_MAX, POPUP_COOLDOWN_MS, BROADCAST_COOLDOWN_MS,
  grantedList, isGrantedAdministratorPlus,
  parseTarget, parsePopup, parseVerity,
  canTarget, broadcastRecipients, grantCheck, revokeCheck, makeThrottle,
  mount
};
