/* JavaScript injector for the Scramjet engine: your own scripts, run on the proxied pages you pick.
   Scripts stay in this browser only. The key deliberately doesn't start with "seal." so account sync skips it. */
(() => {
  const KEY = 'sealInjector.v1';
  const load = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const save = list => localStorage.setItem(KEY, JSON.stringify(list));   // throws if storage is full; the editor shows it

  const esc = s => s.replace(/[.+^${}()|[\]\\?]/g, '\\$&');
  const wild = s => new RegExp('^' + s.split('*').map(esc).join('.*') + '$', 'i');
  // one rule per line: "*", a host ("example.com" includes subdomains), or a URL pattern ("https://*.site.com/path*")
  function matches(rules, url) {
    let u; try { u = new URL(url); } catch (e) { return false; }
    if (!/^https?:$/.test(u.protocol)) return false;
    return rules.split(/[\n,]+/).map(r => r.trim()).filter(Boolean).some(r => {
      if (r === '*' || r === '<all_urls>') return true;
      if (r.includes('://')) return wild(r.replace('://*.', '://*')).test(u.href);
      const h = r.replace(/^\*\./, '').toLowerCase();
      return u.hostname === h || u.hostname.endsWith('.' + h);
    });
  }

  // Tampermonkey-style header: @name, @match, @include, @run-at
  function header(code) {
    const block = /\/\/\s*==UserScript==([\s\S]*?)\/\/\s*==\/UserScript==/.exec(code);
    const out = { match: [] };
    if (!block) return out;
    for (const [, k, v] of block[1].matchAll(/\/\/\s*@([\w-]+)[ \t]+(.+)/g)) {
      if (k === 'name') out.name = v.trim();
      if (k === 'match' || k === 'include') out.match.push(v.trim());
      if (k === 'run-at') out.runAt = v.trim().replace('document-', '');
    }
    return out;
  }

  function inject(win, s) {
    const doc = win.document, el = doc.createElement('script');
    el.textContent = '(function(){try{\n' + s.code + '\n}catch(e){console.error("[seal-inject]",' + JSON.stringify(s.name).replace(/</g, '\\u003c') + ',e)}})();';
    doc.documentElement.appendChild(el);   // Scramjet rewrites it like a page script
    el.remove();
  }

  function run(win, url, isTop) {
    const doc = win.document;
    for (const s of load()) {
      if (!s.enabled || (!isTop && !s.frames) || !matches(s.match, url)) continue;
      const go = () => { try { inject(win, s); } catch (e) { console.warn('[seal-inject]', s.name, e); } };
      if (s.runAt === 'start') go();
      else if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', go, { once: true });
      else go();
    }
  }

  function plugin() {
    const p = new $scramjetController.ManagedPlugin('seal-inject', []);
    const install = p.install.bind(p);
    p.install = frame => {
      install(frame);
      p.tap(frame.hooks.init.post, ctx => {
        try { run(ctx.window, ctx.client.url.href, ctx.isTopLevel); }
        catch (e) { console.warn('[seal-inject] page setup failed', e); }
      });
    };
    return p;
  }

  window.SealInject = { plugin, list: load, save, header, matches };
})();
