/* Chat: link bot names to the Bot maker (the BOT tag comes from the message's title). Works with any chat layout. */
(function () {
  let names = new Set();
  const badge = a => {
    if (!names.has(a.textContent.trim().toLowerCase())) return;
    a.href = 'bots.html';
  };
  const scan = root => (root || document).querySelectorAll('.chat-username').forEach(badge);
  function addLink() {
    const btn = document.getElementById('new-room-btn');
    if (!btn || document.getElementById('bot-maker-link')) return;
    const a = document.createElement('a'); a.id = 'bot-maker-link'; a.href = 'bots.html'; a.className = 'chat-side-add'; a.title = 'Bot maker'; a.textContent = 'Bots';
    a.style.cssText = 'text-decoration:none;font-size:.7rem;width:auto;padding:0 8px;margin-left:4px';
    btn.after(a);
  }
  async function load() {
    try { const r = await fetch('/api/bots', { credentials: 'same-origin' }); names = new Set((await r.json()).map(b => b.name.toLowerCase())); } catch { /* ignore */ }
    scan(); addLink();
  }
  new MutationObserver(m => { for (const x of m) x.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.matches && n.matches('.chat-username')) badge(n); else scan(n); } }); })
    .observe(document.documentElement, { childList: true, subtree: true });
  // Pick up newly made bots without a reload.
  setInterval(load, 60000);
  load();
})();
