/* Bot maker page: create, edit, test and delete your chat bots (NVIDIA NIM). */
(function () {
  const $ = id => document.getElementById(id);
  const req = (path, opts) => API._req(path, opts);
  let editing = null, status = null;

  const signedIn = () => typeof CURRENT_USER !== 'undefined' && !!(CURRENT_USER && CURRENT_USER.username);
  const err = m => { const e = $('bm-error'); e.textContent = m || ''; e.classList.toggle('hidden', !m); };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  function resetForm() {
    editing = null; err('');
    $('bm-form-title').textContent = 'New bot';
    $('bm-save').textContent = 'Create bot';
    $('bm-cancel').style.display = 'none';
    $('bm-name').disabled = false;
    $('bm-name').value = $('bm-desc').value = $('bm-persona').value = '';
    $('bm-model').value = status ? status.defaultModel : '';
    $('bm-temp').value = 0.7; $('bm-tok').value = 200; sync();
  }
  function sync() {
    $('bm-temp-v').textContent = $('bm-temp').value; $('bm-tok-v').textContent = $('bm-tok').value;
    $('bm-counter').textContent = $('bm-persona').value.length + ' / 1500';
  }
  function edit(b) {
    editing = b;
    $('bm-form-title').textContent = 'Edit ' + b.name;
    $('bm-save').textContent = 'Save changes';
    $('bm-cancel').style.display = '';
    $('bm-name').value = b.name; $('bm-desc').value = b.description || ''; $('bm-persona').value = b.persona;
    $('bm-model').value = b.model; $('bm-temp').value = b.temperature; $('bm-tok').value = b.maxTokens; sync();
    $('bm-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function card(b, mine) {
    const c = el('div', 'sg-card');
    const body = el('div', 'sg-body'); c.appendChild(body);
    const head = el('div', 'sg-head');
    const dot = el('span', '', ''); dot.style.cssText = 'width:12px;height:12px;border-radius:50%;display:inline-block;margin-right:8px;background:' + b.color;
    const t = el('span', 'sg-title', '@' + b.name); t.prepend(dot);
    head.appendChild(t);
    head.appendChild(el('span', 'sg-badge sg-badge-' + (b.enabled ? 'planned' : 'declined'), b.enabled ? 'On' : 'Off'));
    body.appendChild(head);
    if (b.description) body.appendChild(el('p', 'sg-text', b.description));
    const meta = el('div', 'sg-meta'); meta.textContent = 'by ' + b.owner + (mine ? ' · ' + b.model + ' · ' + (b.replies || 0) + ' replies' : '');
    body.appendChild(meta);
    if (mine && b.lastError) body.appendChild(el('div', 'sg-note', 'Last error: ' + b.lastError));
    if (!mine) return c;

    const actions = el('div', 'sg-actions'); body.appendChild(actions);
    const btn = (label, fn) => { const x = el('button', 'chip-btn', label); x.type = 'button'; x.addEventListener('click', fn); actions.appendChild(x); return x; };
    btn('Edit', () => edit(b));
    btn(b.enabled ? 'Turn off' : 'Turn on', async () => { try { await req('/api/bots/' + b.id, { method: 'PATCH', body: JSON.stringify({ enabled: !b.enabled }) }); load(); } catch (e) { alert(e.message); } });
    btn('Delete', async () => { if (!confirm('Delete @' + b.name + '?')) return; try { await req('/api/bots/' + b.id, { method: 'DELETE' }); if (editing && editing.id === b.id) resetForm(); load(); } catch (e) { alert(e.message); } });

    const test = el('div', ''); test.style.cssText = 'display:flex;gap:8px;margin-top:10px;flex-wrap:wrap';
    const inp = el('input'); inp.type = 'text'; inp.placeholder = 'Try it: say something to ' + b.name; inp.maxLength = 300; inp.style.flex = '1';
    const go = el('button', 'chip-btn', 'Send'); go.type = 'button';
    const out = el('p', 'sg-text'); out.style.width = '100%';
    const run = async () => {
      if (!inp.value.trim()) return;
      go.disabled = true; out.textContent = 'Thinking…';
      try { const r = await req('/api/bots/' + b.id + '/test', { method: 'POST', body: JSON.stringify({ prompt: inp.value }) }); out.textContent = b.name + ': ' + r.reply; }
      catch (e) { out.textContent = 'Error: ' + e.message; }
      go.disabled = false;
    };
    go.addEventListener('click', run); inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
    test.append(inp, go, out); body.appendChild(test);
    return c;
  }

  async function load() {
    const list = $('bm-list'), all = $('bm-all');
    try {
      const [mine, everyone] = await Promise.all([signedIn() ? req('/api/bots/mine') : [], req('/api/bots')]);
      list.textContent = ''; all.textContent = '';
      if (!signedIn()) list.appendChild(el('p', 'admin-hint', 'Sign in to see your bots.'));
      else if (!mine.length) list.appendChild(el('p', 'admin-hint', 'You haven’t made a bot yet.'));
      mine.forEach(b => list.appendChild(card(b, true)));
      const mineIds = new Set(mine.map(b => b.id));
      const others = everyone.filter(b => !mineIds.has(b.id));
      if (!others.length) all.appendChild(el('p', 'admin-hint', 'No one else has made a bot yet.'));
      others.forEach(b => all.appendChild(card(b, false)));
    } catch { list.textContent = 'Couldn’t load bots.'; }
  }

  async function init() {
    try { status = await req('/api/bots/status'); } catch { status = null; }
    const si = signedIn();
    $('bm-form').classList.toggle('hidden', !si || !status || !status.enabled);
    $('bm-signed-out').classList.toggle('hidden', si);
    if (status) {
      $('bm-status').textContent = !status.enabled ? 'Bots are switched off on this site.'
        : !status.configured ? 'The site owner hasn’t connected an NVIDIA API key yet, so bots can’t answer. You can still set yours up.'
        : 'Connected to NVIDIA NIM. You can have up to ' + status.maxPerUser + ' bots. Bots only reply in public rooms, not DMs.';
      const dl = $('bm-models'); dl.textContent = '';
      status.models.forEach(m => { const o = document.createElement('option'); o.value = m; dl.appendChild(o); });
      if (!editing) $('bm-model').value = status.defaultModel;
    }
    load();
  }

  $('bm-persona').addEventListener('input', sync);
  $('bm-temp').addEventListener('input', sync); $('bm-tok').addEventListener('input', sync);
  $('bm-cancel').addEventListener('click', resetForm);
  $('bm-form').addEventListener('submit', async e => {
    e.preventDefault(); err('');
    const body = { name: $('bm-name').value.trim(), description: $('bm-desc').value, persona: $('bm-persona').value, model: $('bm-model').value.trim(), temperature: Number($('bm-temp').value), maxTokens: Number($('bm-tok').value) };
    $('bm-save').disabled = true;
    try {
      if (editing) { delete body.name; await req('/api/bots/' + editing.id, { method: 'PATCH', body: JSON.stringify(body) }); }
      else await req('/api/bots', { method: 'POST', body: JSON.stringify(body) });
      resetForm(); load();
    } catch (ex) { err(ex.message); }
    $('bm-save').disabled = false;
  });

  document.addEventListener('seal:user-ready', init);
  initSealPage();
})();
