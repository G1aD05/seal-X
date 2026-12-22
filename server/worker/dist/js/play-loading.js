/* Loading screen for the game frame: spinner while it loads, Reload / Keep waiting if it stalls. */
(function () {
  var frame = document.getElementById('play-frame'), title = document.getElementById('play-title');
  if (!frame || !title) return;
  var wrap = frame.parentNode, box = document.createElement('div'), timer;
  wrap.style.position = 'relative';
  box.setAttribute('role', 'status');
  box.style.cssText = 'position:absolute;inset:0;z-index:5;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#17121c;color:#fff;text-align:center;padding:16px';
  box.innerHTML = '<style>@keyframes pl-spin{to{transform:rotate(360deg)}}</style>' +
    '<div class="pl-spin" style="width:42px;height:42px;border:4px solid #ffffff30;border-top-color:#fff;border-radius:50%;animation:pl-spin .9s linear infinite"></div>' +
    '<div class="pl-text"></div><div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">' +
    '<button type="button" class="btn-primary pl-retry">Reload</button><button type="button" class="btn-ghost pl-wait">Keep waiting</button></div>';
  wrap.appendChild(box);
  var spin = box.querySelector('.pl-spin'), text = box.querySelector('.pl-text'),
      retry = box.querySelector('.pl-retry'), wait = box.querySelector('.pl-wait');
  function state(message, busy, canRetry, canWait) {
    text.textContent = message; spin.style.display = busy ? '' : 'none';
    retry.style.display = canRetry ? '' : 'none'; wait.style.display = canWait ? '' : 'none';
    box.style.display = 'flex';
  }
  function loading() {
    var name = frame.getAttribute('src') ? title.textContent : 'your game';
    state('Loading ' + name + '…', true, false, false);
    clearTimeout(timer);
    timer = setTimeout(function () { state('This is taking longer than usual.', true, true, true); }, 15000);
  }
  frame.addEventListener('load', function () {
    if (!frame.getAttribute('src')) return;          // the empty frame's own load
    clearTimeout(timer); box.style.display = 'none';
  });
  new MutationObserver(loading).observe(frame, { attributes: true, attributeFilter: ['src'] });
  // the page gave up before the frame got an address: show why, with a way to try again
  new MutationObserver(function () {
    if (!frame.getAttribute('src') && /^(No game|That one|Could not)/.test(title.textContent)) {
      clearTimeout(timer); state(title.textContent, false, true, false);
    }
  }).observe(title, { childList: true, characterData: true, subtree: true });
  retry.onclick = function () {
    var src = frame.getAttribute('src');
    if (src) frame.src = src; else location.reload();
  };
  wait.onclick = function () { state('Still loading ' + title.textContent + '…', true, true, false); };
  loading();
})();
