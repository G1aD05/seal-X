/* Severe command bar.
   Open it from any page with  /  or  Ctrl/⌘+K, or by swiping down (from the top of the page, on touch screens).
   Type to:  open a URL in the proxy  ·  ask the AI a question  ·  jump to a page on the site.
     ?question   forces "ask AI"      >name   forces "go to a page"      Tab   cycles the mode
     Enter runs the highlighted row;  Shift/Ctrl/⌘+Enter opens a URL in a new proxy tab.
   Self-contained: injects its own markup (in a shadow root, so page CSS can't touch it) and styles.
   Skip a page with <html data-no-cmdbar>.  API: SealCmdBar.open() / .close() / .toggle() */
(function () {
  'use strict';
  if (window.SealCmdBar) return;
  var de = document.documentElement;
  if (de.hasAttribute('data-no-cmdbar')) return;

  var IN_CHROME = false;           // proxy.html's toolbar strip inside gust.html: forwards keys to the page above it
  try { IN_CHROME = !!window.__SEAL_CHROME || new URLSearchParams(location.search).get('chrome') === '1'; } catch (e) { /* ignore */ }
  var framed = false;
  try { framed = window.top !== window; } catch (e) { framed = true; }
  if (framed && !IN_CHROME) return; // never run inside embedded frames (games, previews, ...)

  var ADD = EventTarget.prototype.addEventListener;
  // Uses the top page's own addEventListener so it also works on a proxied page whose window methods are rewritten.
  function on(target, type, fn, opts) { try { ADD.call(target, type, fn, opts); } catch (e) { /* ignore */ } }

  function isTyping(e) {
    var t = (e.composedPath && e.composedPath()[0]) || e.target;
    if (!t || t.nodeType !== 1) return false;
    var tag = t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return true;
    var role = t.getAttribute && t.getAttribute('role');
    return role === 'textbox' || role === 'combobox' || role === 'searchbox';
  }

  /* ───────────── input: keyboard + swipe, attached to the page and to proxied pages ───────────── */
  function hotkeys(allowSlash, api) {
    return function (e) {
      var k = e.key;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (k === 'k' || k === 'K')) {
        e.preventDefault(); e.stopPropagation(); api.toggle(); return;
      }
      if (allowSlash && k === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && !isTyping(e) && !api.isOpen()) {
        e.preventDefault(); api.open();
      }
    };
  }

  if (IN_CHROME) {
    var up = function () { try { return window.parent.SealCmdBar; } catch (e) { return null; } };
    on(window, 'keydown', hotkeys(true, {
      toggle: function () { var p = up(); if (p) p.toggle(); },
      open: function () { var p = up(); if (p) p.open(); },
      isOpen: function () { var p = up(); return !!(p && p.isOpen()); }
    }), true);
    return;
  }

  function blockedSwipeTarget(t) {
    return !!(t && t.closest && t.closest('input,textarea,select,canvas,video,iframe,[contenteditable="true"],[data-no-swipe]'));
  }
  function atTop(t, doc) {
    var se = doc.scrollingElement || doc.documentElement;
    if ((se && se.scrollTop > 0) || (doc.body && doc.body.scrollTop > 0)) return false;
    var view = doc.defaultView;
    for (var el = t; el && el.nodeType === 1 && el !== doc.body && el !== doc.documentElement; el = el.parentElement) {
      var oy; try { oy = view.getComputedStyle(el).overflowY; } catch (e) { break; }
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1 && el.scrollTop > 0) return false;
    }
    return true;
  }
  function swipe(win, doc, api) {
    var sx = 0, sy = 0, tracking = false, fired = false;
    function stop() { tracking = false; }
    on(win, 'touchstart', function (e) {
      tracking = false; fired = false;
      if (e.touches.length !== 1 || api.isOpen()) return;
      var t = e.target;
      if (blockedSwipeTarget(t) || !atTop(t, doc)) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; tracking = true;
    }, { passive: true, capture: true });
    on(win, 'touchmove', function (e) {
      if (!tracking || fired) return;
      var t = e.touches[0], dy = t.clientY - sy, dx = t.clientX - sx;
      if (dy < -12 || (Math.abs(dx) > 24 && Math.abs(dx) > dy * 0.8)) { tracking = false; return; }   // scrolling up / sideways
      if (dy >= 90 && Math.abs(dx) < dy * 0.6) { fired = true; tracking = false; api.open(); }
    }, { passive: true, capture: true });
    on(win, 'touchend', stop, { passive: true, capture: true });
    on(win, 'touchcancel', stop, { passive: true, capture: true });
  }
  /* On touch screens a pull-down at the top of a page would otherwise reload it. */
  function noPullToRefresh(doc) {
    try {
      if (!window.matchMedia || !window.matchMedia('(pointer: coarse)').matches) return;
      var s = doc.createElement('style');
      s.textContent = 'html{overscroll-behavior-y:contain}';
      (doc.head || doc.documentElement).appendChild(s);
    } catch (e) { /* ignore */ }
  }

  /* ───────────── what the bar can do ───────────── */
  var PAGES = [
    { id: 'home',     label: 'Home',          href: '/',                 file: 'index.html',       kw: 'start main landing' },
    { id: 'games',    label: 'Games',         href: '/1.html',           file: '1.html',           kw: 'play arcade' },
    { id: 'tools',    label: 'Tools',         href: '/tools.html',       file: 'tools.html',       kw: 'utilities' },
    { id: 'browser',  label: 'Browser',       href: '/proxy.html',       file: 'proxy.html',       kw: 'proxy web browse tabs' },
    { id: 'ai',       label: 'AI',            href: '/ai.html',          file: 'ai.html',          kw: 'assistant ask chatbot' },
    { id: 'chat',     label: 'Chat',          href: '/chat.html',        file: 'chat.html',        kw: 'messages talk rooms' },
    { id: 'worlds',   label: 'Worlds',        href: '/worlds.html',      file: 'worlds.html',      kw: 'community user-made' },
    { id: 'studio',   label: 'World Studio',  href: '/studio.html',      file: 'studio.html',      kw: 'editor build create worlds' },
    { id: 'scripting',label: 'World scripting guide', href: '/scripting.html', file: 'scripting.html', kw: 'docs documentation lua api' },
    { id: 'shop',     label: 'Shop',          href: '/shop.html',        file: 'shop.html',        kw: 'store rings coins buy' },
    { id: 'market',   label: 'Market',        href: '/market.html',      file: 'market.html',      kw: 'trade marketplace' },
    { id: 'ideas',    label: 'Ideas',         href: '/suggestions.html', file: 'suggestions.html', kw: 'suggestions feedback requests' },
    { id: 'profile',  label: 'Profile',       href: '/profile.html',     file: 'profile.html',     kw: 'account me avatar settings' },
    { id: 'screenlink', label: 'ScreenLink',  href: '/screenlink.html',  file: 'screenlink.html',  kw: 'screen share remote', tier6: true }
  ];
  var curFile = (location.pathname.split('/').pop() || 'index.html').toLowerCase();

  function pageList() {
    var tier6 = false;
    try { tier6 = typeof CURRENT_USER !== 'undefined' && !!(CURRENT_USER && CURRENT_USER.isTier6); } catch (e) { /* ignore */ }
    return PAGES.filter(function (p) { return !p.tier6 || tier6; });
  }
  function matchPages(q) {
    q = q.toLowerCase().trim();
    var list = pageList();
    if (!q) return list;
    var scored = [];
    list.forEach(function (p) {
      var label = p.label.toLowerCase(), words = (label + ' ' + p.kw).split(/\s+/), s = 0;
      if (label === q) s = 100;
      else if (label.indexOf(q) === 0) s = 80;
      else if (words.some(function (w) { return w.indexOf(q) === 0; })) s = 50;
      else if (q.length > 1 && (label + ' ' + p.kw).indexOf(q) >= 0) s = 20;
      if (s) scored.push({ p: p, s: s });
    });
    scored.sort(function (a, b) { return b.s - a.s; });
    return scored.map(function (x) { return x.p; });
  }

  function looksLikeUrl(s) {
    s = (s || '').trim();
    if (!s) return false;
    if (/^(about|data|blob|javascript|file|vbscript):/i.test(s)) return false;
    if (/^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(s)) return true;
    if (/\s/.test(s)) return false;
    return /^localhost(:\d+)?([\/?#].*)?$/i.test(s) ||
      /^[\w-]+(\.[\w-]+)+(:\d+)?([\/?#].*)?$/.test(s) ||
      /^\d{1,3}(\.\d{1,3}){3}(:\d+)?([\/?#].*)?$/.test(s);
  }
  function canNewProxyTab() { return !!(window.__sealGust || window.__sealProxy); }

  /* Open an address (or search terms) in the proxy: this page's own tab when it is the browser, else the browser page. */
  function openInProxy(raw, newTab) {
    raw = (raw || '').trim();
    if (!raw) return;
    api.close(true);
    var g = window.__sealGust;
    if (g) {                                   // GUST engine
      if (newTab) { g.newTab(); setTimeout(function () { g.go(raw); }, 90); } else g.go(raw);
      return;
    }
    if (window.__sealProxy) { window.__sealProxy.go(raw, !!newTab); return; }   // Scramjet engine (proxy.html)
    location.href = '/proxy.html?url=' + encodeURIComponent(raw);
  }
  function gotoPage(p) {
    api.close(true);
    if (p.file === curFile) return;
    location.href = p.href;
  }

  /* ───────────── icons ───────────── */
  var IC = {
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
    arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    cmd: '<path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3"/>'
  };
  function icon(name, size) {
    return '<svg width="' + (size || 18) + '" height="' + (size || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[name] + '</svg>';
  }

  /* ───────────── styles ───────────── */
  var CSS =
    ':host{all:initial;--cb-bg:var(--bg-2,#1a1320);--cb-surface:var(--surface,#221829);--cb-hover:var(--bg-4,#2c2136);' +
      '--cb-border:var(--border-2,rgba(255,255,255,.16));--cb-text:var(--text,#f3ebf5);--cb-text2:var(--text-2,#cdbfd2);--cb-text3:var(--text-3,#93849a);' +
      '--cb-accent:var(--accent,#ff7ab8);--cb-glow:var(--accent-glow,rgba(255,122,184,.28));' +
      'font-family:var(--font-display,"Bricolage Grotesque",system-ui,-apple-system,"Segoe UI",sans-serif);}' +
    '*{box-sizing:border-box}' +
    '.layer{position:fixed;inset:0;z-index:2147483000;display:flex;justify-content:center;align-items:flex-start;' +
      'padding:calc(env(safe-area-inset-top,0px) + 10vh) 14px 14px;opacity:0;transition:opacity .15s ease}' +
    '.layer[hidden]{display:none}' +
    '.layer.on{opacity:1}' +
    '.mask{position:absolute;inset:0;background:rgba(8,5,12,.55);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px)}' +
    '.panel{position:relative;width:100%;max-width:640px;max-height:min(620px,calc(100vh - 14vh));max-height:min(620px,calc(100dvh - 14vh));' +
      'display:flex;flex-direction:column;background:var(--cb-bg);color:var(--cb-text);border:1px solid var(--cb-border);border-radius:18px;' +
      'box-shadow:0 24px 70px rgba(0,0,0,.5),0 0 0 4px var(--cb-glow);overflow:hidden;transform:translateY(-18px) scale(.985);transition:transform .18s cubic-bezier(.2,.9,.3,1)}' +
    '.layer.on .panel{transform:none}' +
    '@media (prefers-reduced-motion:reduce){.layer,.panel{transition:none}}' +
    '.row{display:flex;align-items:center;gap:10px;padding:12px 12px 12px 16px;border-bottom:1px solid var(--cb-border)}' +
    '.lead{flex:none;display:inline-flex;color:var(--cb-accent)}' +
    '.in{flex:1;min-width:0;background:transparent;border:0;outline:0;box-shadow:none;color:var(--cb-text);font:inherit;font-size:17px;padding:6px 0;appearance:none;-webkit-appearance:none}' +
    '.in::placeholder{color:var(--cb-text3)}' +
    '.kbd{flex:none;font:600 11px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--cb-text3);border:1px solid var(--cb-border);border-radius:6px;padding:3px 6px;background:transparent;cursor:pointer}' +
    '.kbd:hover{color:var(--cb-text)}' +
    '.chips{display:flex;gap:6px;padding:9px 12px 0;flex-wrap:wrap}' +
    '.chip{font-size:12.5px;font-weight:600;font-family:inherit;color:var(--cb-text2);background:transparent;border:1px solid var(--cb-border);border-radius:99px;padding:5px 11px;cursor:pointer}' +
    '.chip:hover{background:var(--cb-hover);color:var(--cb-text)}' +
    '.chip[aria-pressed="true"]{background:var(--cb-accent);border-color:var(--cb-accent);color:#1a0f1e}' +
    '.list{overflow:auto;padding:8px;display:flex;flex-direction:column;gap:2px;min-height:0}' +
    '.item{display:flex;align-items:center;gap:12px;width:100%;text-align:left;font:inherit;color:var(--cb-text);background:transparent;border:0;border-radius:11px;padding:10px 12px;cursor:pointer}' +
    '.item .ic{flex:none;display:inline-flex;color:var(--cb-text3)}' +
    '.item .tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}' +
    '.item .t{font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.item .s{font-size:12.5px;color:var(--cb-text3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.item .tag{flex:none;font-size:11.5px;color:var(--cb-text3);border:1px solid var(--cb-border);border-radius:99px;padding:2px 8px}' +
    '.item.sel{background:var(--cb-hover)}' +
    '.item.sel .ic{color:var(--cb-accent)}' +
    '.empty{padding:22px 16px;text-align:center;color:var(--cb-text3);font-size:14px}' +
    '.ai{display:flex;flex-direction:column;min-height:0;flex:1}' +
    '.ai[hidden],.list[hidden],.chips[hidden]{display:none}' +
    '.aihead{display:flex;align-items:center;gap:6px;padding:8px 12px;border-bottom:1px solid var(--cb-border)}' +
    '.aihead .sp{flex:1}' +
    '.btn{font-size:12.5px;font-weight:600;font-family:inherit;display:inline-flex;align-items:center;gap:6px;color:var(--cb-text2);background:transparent;border:1px solid var(--cb-border);border-radius:9px;padding:5px 10px;cursor:pointer}' +
    '.btn:hover{background:var(--cb-hover);color:var(--cb-text)}' +
    '.btn[hidden]{display:none}' +
    '.log{overflow:auto;padding:14px 16px;display:flex;flex-direction:column;gap:14px;min-height:80px}' +
    '.msg{font-size:15px;line-height:1.55;word-wrap:break-word;overflow-wrap:anywhere}' +
    '.msg.user{align-self:flex-end;max-width:88%;background:var(--cb-hover);border-radius:14px 14px 4px 14px;padding:8px 12px;white-space:pre-wrap}' +
    '.msg.bot{color:var(--cb-text)}' +
    '.msg.bot.pending{color:var(--cb-text3)}' +
    '.msg.err{color:#ff8a8a;background:rgba(255,90,90,.1);border:1px solid rgba(255,90,90,.3);border-radius:10px;padding:8px 12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}' +
    '.msg .tool{font-size:12.5px;color:var(--cb-text3);margin-bottom:4px}' +
    '.msg code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9em;background:var(--cb-hover);border-radius:5px;padding:1px 5px}' +
    '.code{margin:8px 0;border:1px solid var(--cb-border);border-radius:10px;overflow:hidden;background:var(--cb-surface)}' +
    '.code .bar{display:flex;align-items:center;justify-content:space-between;padding:4px 6px 4px 10px;font-size:11.5px;color:var(--cb-text3);border-bottom:1px solid var(--cb-border)}' +
    '.code pre{margin:0;padding:10px 12px;overflow:auto;font-size:12.5px;line-height:1.5}' +
    '.code pre code{background:none;padding:0;font-size:inherit}' +
    '.foot{display:flex;gap:14px;flex-wrap:wrap;padding:9px 16px;border-top:1px solid var(--cb-border);font-size:12px;color:var(--cb-text3)}' +
    '.foot b{font-weight:600;color:var(--cb-text2)}.foot.aiv .desk{display:none}' +
    '*{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--sv-lilac,#c58bea) 60%,transparent) transparent}' +
    '::-webkit-scrollbar{width:12px;height:12px}::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent}::-webkit-scrollbar-button{display:none}' +
    '::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--sv-lilac,#c58bea) 60%,transparent);background-clip:padding-box;border:3px solid transparent;border-radius:999px;min-height:36px}' +
    '::-webkit-scrollbar-thumb:hover{background:var(--sv-lilac,#c58bea);background-clip:padding-box}' +
    '::-webkit-scrollbar-thumb:active{background:var(--sv-pink,#f49bc8);background-clip:padding-box}' +
    '@media (max-width:520px){.layer{padding-top:calc(env(safe-area-inset-top,0px) + 8px)}.panel{border-radius:16px}.foot .desk{display:none}}' +
    '@media (hover:none){.foot .desk{display:none}}' +
    '@media (hover:hover) and (min-width:521px){.foot .touch{display:none}}';

  /* ───────────── the bar ───────────── */
  var host = null, root = null, el = {};
  var S = { open: false, mode: 'auto', view: 'cmd', items: [], sel: 0 };
  var aiHistory = [], aiBusy = false, aiCtl = null, prevFocus = null, hideTimer = null;
  var MODES = [['auto', 'All'], ['url', 'Open URL'], ['ai', 'Ask AI'], ['page', 'Go to page']];

  function build() {
    if (host) return;
    host = document.createElement('div');
    host.setAttribute('data-seal-cmdbar', '');
    root = host.attachShadow({ mode: 'open' });
    var style = document.createElement('style'); style.textContent = CSS;
    var layer = document.createElement('div'); layer.className = 'layer'; layer.hidden = true;
    layer.innerHTML =
      '<div class="mask"></div>' +
      '<div class="panel" role="dialog" aria-modal="true" aria-label="Command bar">' +
        '<div class="row"><span class="lead">' + icon('cmd', 20) + '</span>' +
          '<input class="in" type="text" enterkeyhint="go" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Command" placeholder="Open a URL, ask AI, or go to a page…">' +
          '<button class="kbd" type="button" aria-label="Close">esc</button></div>' +
        '<div class="chips" role="group" aria-label="Mode"></div>' +
        '<div class="list" role="listbox"></div>' +
        '<div class="ai" hidden>' +
          '<div class="aihead">' +
            '<button class="btn b-back" type="button">' + icon('back', 14) + ' Commands</button><span class="sp"></span>' +
            '<button class="btn b-stop" type="button" hidden>Stop</button>' +
            '<button class="btn b-new" type="button">New chat</button>' +
            '<button class="btn b-page" type="button">Open on AI page ' + icon('arrow', 14) + '</button>' +
          '</div>' +
          '<div class="log" aria-live="polite"></div>' +
        '</div>' +
        '<div class="foot"><span class="desk"><b>↑↓</b> choose</span><span class="desk"><b>Tab</b> switch mode</span>' +
          '<span><b>Enter</b> <span class="lbl">run</span></span><span class="desk newtab"><b>Shift+Enter</b> new proxy tab</span>' +
          '<span class="touch">Swipe down from the top of any page to open this</span></div>' +
      '</div>';
    root.append(style, layer);
    var q = function (s) { return layer.querySelector(s); };
    el = { layer: layer, input: q('.in'), chips: q('.chips'), list: q('.list'), ai: q('.ai'), log: q('.log'),
           stop: q('.b-stop'), foot: q('.foot'), newtab: q('.newtab'), lbl: q('.lbl') };

    MODES.forEach(function (m) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = m[1]; b.setAttribute('data-mode', m[0]);
      b.addEventListener('click', function () { setMode(m[0]); el.input.focus(); });
      el.chips.appendChild(b);
    });
    q('.mask').addEventListener('click', function () { api.close(); });
    q('.kbd').addEventListener('click', function () { api.close(); });
    q('.b-back').addEventListener('click', function () { showView('cmd'); el.input.focus(); });
    q('.b-new').addEventListener('click', function () { aiAbort(); aiHistory = []; el.log.textContent = ''; el.input.focus(); });
    el.stop.addEventListener('click', aiAbort);
    q('.b-page').addEventListener('click', function () {
      try { sessionStorage.setItem('seal.cmdbar.ai', JSON.stringify(aiHistory)); } catch (e) { /* ignore */ }
      api.close(true); location.href = '/ai.html';
    });
    el.list.addEventListener('mousemove', function (e) {
      var it = e.target.closest && e.target.closest('.item'); if (!it) return;
      var i = +it.getAttribute('data-i'); if (i !== S.sel) { S.sel = i; markSel(false); }
    });
    el.list.addEventListener('click', function (e) {
      var it = e.target.closest && e.target.closest('.item'); if (!it) return;
      runItem(+it.getAttribute('data-i'), e.shiftKey || e.ctrlKey || e.metaKey);
    });
    el.input.addEventListener('input', refresh);
    el.layer.addEventListener('keydown', onKey);
    host.addEventListener('keydown', function (e) { e.stopPropagation(); });   // keep typing out of the page's own shortcuts
    host.addEventListener('keyup', function (e) { e.stopPropagation(); });
    host.addEventListener('keypress', function (e) { e.stopPropagation(); });
    de.appendChild(host);
  }

  function setMode(m) { S.mode = m; refresh(); if (S.view === 'ai') showView('cmd'); }
  function showView(v) {
    S.view = v;
    var ai = v === 'ai';
    el.ai.hidden = !ai; el.list.hidden = ai; el.chips.hidden = ai;
    el.foot.classList.toggle('aiv', ai); el.lbl.textContent = ai ? 'send' : 'run';
    el.input.placeholder = ai ? 'Ask a follow-up…' : 'Open a URL, ask AI, or go to a page…';
    if (!ai) refresh();
  }
  function effective() {
    var raw = el.input.value, m = S.mode;
    if (m === 'auto') {
      if (/^\s*\?/.test(raw)) return { mode: 'ai', q: raw.replace(/^\s*\?\s*/, '') };
      if (/^\s*>/.test(raw)) return { mode: 'page', q: raw.replace(/^\s*>\s*/, '') };
    }
    return { mode: m, q: raw.trim() };
  }

  function buildItems() {
    var e = effective(), q = e.q, items = [];
    var urlItem = function () {
      var isUrl = looksLikeUrl(q);
      return { icon: isUrl ? 'globe' : 'search', title: isUrl ? q : 'Search the web for “' + q + '”', sub: isUrl ? 'Open in the proxy' : 'Opens search results in the proxy', tag: 'Proxy',
        run: function (nt) { openInProxy(q, nt); } };
    };
    var newTabItem = function () {
      return canNewProxyTab() ? { icon: 'plus', title: 'Open in a new proxy tab', sub: q, tag: 'Proxy', run: function () { openInProxy(q, true); } } : null;
    };
    var aiItem = function () { return { icon: 'sparkles', title: 'Ask AI: ' + q, sub: 'Get an answer without leaving this page', tag: 'AI', run: function () { ask(q); } }; };
    var pageItems = function (query) {
      return matchPages(query).map(function (p) {
        var here = p.file === curFile;
        return { icon: 'arrow', title: p.label, sub: here ? 'You are here' : p.href.replace(/^\//, '') || 'Home', tag: 'Page', run: function () { gotoPage(p); } };
      });
    };
    if (e.mode === 'ai') { if (q) items.push(aiItem()); return items; }
    if (e.mode === 'url') { if (q) { items.push(urlItem()); var nt = newTabItem(); if (nt) items.push(nt); } return items; }
    if (e.mode === 'page') return pageItems(q);
    // auto
    if (!q) return pageItems('');
    if (looksLikeUrl(q)) { items.push(urlItem()); var n2 = newTabItem(); if (n2) items.push(n2); return items.concat(pageItems(q)); }
    var sentence = q.split(/\s+/).length >= 4 || /\?\s*$/.test(q), pages = pageItems(q);
    if (sentence) return [aiItem(), urlItem()].concat(pages);
    return pages.concat([urlItem(), aiItem()]);
  }

  function refresh() {
    if (S.view !== 'cmd') return;
    el.chips.querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', String(c.getAttribute('data-mode') === S.mode)); });
    el.newtab.hidden = !canNewProxyTab();
    S.items = buildItems(); S.sel = 0;
    el.list.textContent = '';
    if (!S.items.length) {
      var em = document.createElement('div'); em.className = 'empty';
      em.textContent = effective().mode === 'page' ? 'No page matches that.' : 'Type a URL, a question, or a page name.';
      el.list.appendChild(em); return;
    }
    S.items.forEach(function (it, i) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'item'; b.setAttribute('role', 'option'); b.setAttribute('data-i', i);
      b.innerHTML = '<span class="ic">' + icon(it.icon) + '</span><span class="tx"><span class="t"></span><span class="s"></span></span><span class="tag"></span>';
      b.querySelector('.t').textContent = it.title; b.querySelector('.s').textContent = it.sub || ''; b.querySelector('.tag').textContent = it.tag || '';
      el.list.appendChild(b);
    });
    markSel(true);
  }
  function markSel(scroll) {
    var nodes = el.list.querySelectorAll('.item');
    nodes.forEach(function (n, i) { var on_ = i === S.sel; n.classList.toggle('sel', on_); n.setAttribute('aria-selected', String(on_)); if (on_ && scroll) n.scrollIntoView({ block: 'nearest' }); });
  }
  function runItem(i, newTab) { var it = S.items[i]; if (it) it.run(newTab); }

  function onKey(e) {
    if (e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); api.close(); return; }
    if (S.view === 'ai') {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); var t = el.input.value.trim(); if (t && !aiBusy) { el.input.value = ''; ask(t); } }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!S.items.length) return;
      S.sel = (S.sel + (e.key === 'ArrowDown' ? 1 : -1) + S.items.length) % S.items.length; markSel(true);
    } else if (e.key === 'Enter') {
      e.preventDefault(); runItem(S.sel, e.shiftKey || e.ctrlKey || e.metaKey);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      var ids = MODES.map(function (m) { return m[0]; }), i = ids.indexOf(S.mode);
      setMode(ids[(i + (e.shiftKey ? ids.length - 1 : 1)) % ids.length]);
    }
  }

  /* ───────────── ask the AI (same endpoint and line protocol as the AI page) ───────────── */
  function renderInline(parent, text) {
    text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).forEach(function (part) {
      if (!part) return;
      var n;
      if (part.length > 2 && part[0] === '`' && part[part.length - 1] === '`') { n = document.createElement('code'); n.textContent = part.slice(1, -1); }
      else if (part.length > 4 && part.slice(0, 2) === '**' && part.slice(-2) === '**') { n = document.createElement('strong'); n.textContent = part.slice(2, -2); }
      else n = document.createTextNode(part);
      parent.appendChild(n);
    });
  }
  function renderMd(target, text) {          // fenced code, `inline code`, **bold**; everything goes in as text nodes
    target.textContent = '';
    text.split(/```/).forEach(function (part, i) {
      if (i % 2 === 1) {
        var nl = part.indexOf('\n'), hasLang = nl >= 0 && /^[\w+#.-]*$/.test(part.slice(0, nl).trim());
        var lang = hasLang ? part.slice(0, nl).trim().toLowerCase() : '', body = hasLang ? part.slice(nl + 1) : part;
        var wrap = document.createElement('div'); wrap.className = 'code';
        var bar = document.createElement('div'); bar.className = 'bar';
        var lab = document.createElement('span'); lab.textContent = lang || 'code';
        var copy = document.createElement('button'); copy.type = 'button'; copy.className = 'btn'; copy.textContent = 'Copy';
        var pre = document.createElement('pre'), code = document.createElement('code'); code.textContent = body.replace(/\n$/, ''); pre.appendChild(code);
        copy.addEventListener('click', function () {
          var done = function () { copy.textContent = 'Copied'; setTimeout(function () { copy.textContent = 'Copy'; }, 1200); };
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code.textContent).then(done, function () {});
        });
        bar.append(lab, copy); wrap.append(bar, pre); target.appendChild(wrap);
      } else if (part) {
        var block = document.createElement('div');
        part.replace(/^\n+|\n+$/g, '').split('\n').forEach(function (line, n, arr) { renderInline(block, line); if (n < arr.length - 1) block.appendChild(document.createElement('br')); });
        target.appendChild(block);
      }
    });
  }
  function addMsg(kind, text) {
    var d = document.createElement('div'); d.className = 'msg ' + kind;
    if (text) d.textContent = text;
    el.log.appendChild(d); el.log.scrollTop = el.log.scrollHeight;
    return d;
  }
  function setBusy(on) { aiBusy = on; el.stop.hidden = !on; }
  function aiAbort() { if (aiCtl) aiCtl.abort(); }

  async function ask(text) {
    text = (text || '').trim();
    if (!text || aiBusy) return;
    el.input.value = '';
    showView('ai');
    aiHistory.push({ role: 'user', content: text });
    addMsg('user', text);
    var row = addMsg('bot pending', 'Thinking…'), answer = '', toolNote = null;
    setBusy(true); aiCtl = new AbortController();
    try {
      var res = await fetch('/api/ai/chat', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: aiHistory.slice(-24) }), signal: aiCtl.signal });
      if (!res.ok) {
        var j = {}; try { j = await res.json(); } catch (x) { /* no body */ }
        var err = new Error(j.error || 'The AI could not answer (' + res.status + ').'); err.status = res.status; throw err;
      }
      var reader = res.body.getReader(), dec = new TextDecoder(), buf = '';
      for (;;) {
        var r = await reader.read(); if (r.done) break;
        buf += dec.decode(r.value, { stream: true });
        var i;
        while ((i = buf.indexOf('\n')) >= 0) {
          var line = buf.slice(0, i); buf = buf.slice(i + 1);
          if (!line.trim()) continue;
          var m; try { m = JSON.parse(line); } catch (x) { continue; }
          if (m.type === 'content') { answer += m.text; row.classList.remove('pending'); renderMd(row, answer); if (toolNote) row.insertBefore(toolNote, row.firstChild); el.log.scrollTop = el.log.scrollHeight; }
          else if (m.type === 'tool') {
            row.classList.remove('pending'); if (!answer) row.textContent = '';
            if (!toolNote) { toolNote = document.createElement('div'); toolNote.className = 'tool'; }
            toolNote.textContent = m.phase === 'start' ? 'Testing in the sandbox…' : (m.ok ? '✓ ' : '✗ ') + (m.summary || 'Sandbox test');
            if (!toolNote.parentNode) row.insertBefore(toolNote, row.firstChild);
          } else if (m.type === 'error') throw new Error(m.error);
        }
      }
      if (!answer) throw new Error('The AI sent an empty answer. Try again.');
      aiHistory.push({ role: 'assistant', content: answer });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        if (answer) aiHistory.push({ role: 'assistant', content: answer }); else { aiHistory.pop(); row.remove(); }
      } else {
        aiHistory.pop(); row.remove();
        var box = addMsg('err'); var span = document.createElement('span'); span.textContent = (err && err.message) || 'Something went wrong.'; box.appendChild(span);
        if (err && (err.status === 401 || err.status === 403)) {
          var si = document.createElement('button'); si.type = 'button'; si.className = 'btn'; si.textContent = 'Sign in';
          si.addEventListener('click', function () {
            api.close(true);
            var a = document.getElementById('auth-btn');
            if (a) a.click(); else location.href = '/';
          });
          box.appendChild(si);
        }
      }
    } finally {
      row.classList.remove('pending'); setBusy(false); aiCtl = null;
      if (S.open) el.input.focus();
    }
  }

  /* ───────────── public API ───────────── */
  var api = {
    isOpen: function () { return S.open; },
    open: function (opts) {
      build();
      if (S.open) { el.input.focus(); return; }
      clearTimeout(hideTimer);
      try { prevFocus = document.activeElement; } catch (e) { prevFocus = null; }
      S.open = true;
      el.layer.hidden = false;
      void el.layer.offsetWidth;
      el.layer.classList.add('on');
      if (opts && typeof opts.query === 'string') el.input.value = opts.query;
      if (S.view === 'ai' && aiHistory.length) showView('ai'); else showView('cmd');
      el.input.focus(); el.input.select();
      if (el.log) el.log.scrollTop = el.log.scrollHeight;
    },
    close: function (leaving) {
      if (!S.open) return;
      S.open = false;
      el.layer.classList.remove('on');
      hideTimer = setTimeout(function () { el.layer.hidden = true; }, 170);
      el.input.blur();
      if (!leaving && prevFocus && prevFocus.focus) { try { prevFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      prevFocus = null;
    },
    toggle: function () { S.open ? api.close() : api.open(); }
  };
  window.SealCmdBar = api;

  /* ───────────── wire it up ───────────── */
  on(window, 'keydown', hotkeys(true, api), true);
  swipe(window, document, api);
  noPullToRefresh(document);

  /* The proxy shows pages in same-origin frames (Scramjet: .pframe, GUST: #frame). Keys and swipes made while one of
     those has focus never reach this page, so give each loaded document the same listeners. Only Ctrl/⌘+K and the
     swipe work there: "/" is left alone because websites use it for their own shortcuts. */
  var seen = typeof WeakSet === 'function' ? new WeakSet() : null;
  function hookFrames() {
    var frames = document.querySelectorAll('iframe.pframe, iframe#frame');
    for (var i = 0; i < frames.length; i++) {
      var w, d;
      try { w = frames[i].contentWindow; d = w && w.document; } catch (e) { continue; }   // cross-origin: nothing to do
      if (!d || (seen && seen.has(d))) continue;
      if (seen) seen.add(d);
      on(w, 'keydown', hotkeys(false, api), true);
      swipe(w, d, api);
      noPullToRefresh(d);
    }
  }
  setInterval(hookFrames, 700);
  hookFrames();
})();
