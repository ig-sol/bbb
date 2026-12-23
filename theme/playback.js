(() => {
  'use strict';
  const logo = document.getElementById('kotora-playback-enhancements')?.dataset.logo || '/branding/logo-c0aef2f34cc0.png';
  const labels = {
    'Side section': 'Camera, chat và ghi chú', 'Toggle theme': 'Đổi giao diện sáng/tối',
    Search: 'Tìm trong bản ghi', 'Swap content': 'Đổi vùng trình chiếu và camera',
    'Fullscreen content': 'Phóng to hoặc thu nhỏ bài giảng', 'Play Video': 'Phát bản ghi',
    Play: 'Phát', Pause: 'Tạm dừng', Mute: 'Tắt tiếng', Unmute: 'Bật tiếng',
    'Seek back 15 seconds': 'Lùi 10 giây', 'Seek forward 15 seconds': 'Tiến 10 giây',
    'Playback Rate': 'Tốc độ phát', 'Picture-in-Picture': 'Cửa sổ nổi',
  };
  const mobile = matchMedia('(max-width: 720px), (max-width: 960px) and (max-height: 500px)');
  const initialized = new WeakSet();
  function update() {
    const player = document.querySelector('.player-wrapper');
    if (!player) return;
    const left = player.querySelector('.top-bar .left');
    if (left && !left.querySelector('.kotora-brand')) {
      const brand = document.createElement('div'); brand.className = 'kotora-brand';
      const img = new Image(); img.src = logo; img.alt = 'Kotora'; img.width = 124; img.height = 38;
      const contact = document.createElement('div'); contact.className = 'kotora-contact';
      for (const [text, href] of [['0914491211', 'tel:0914491211'], ['support@kotora.edu.vn', 'mailto:support@kotora.edu.vn']]) {
        const link = document.createElement('a'); link.textContent = text; link.href = href; contact.append(link);
      }
      brand.append(img, contact); left.append(brand);
    }
    const side = player.querySelector('.top-bar .left button');
    if (side) {
      const expanded = !player.classList.contains('hidden-section') && !player.classList.contains('fullscreen-content');
      side.setAttribute('aria-expanded', String(expanded));
      side.setAttribute('aria-controls', 'chat');
    }
    const panel = player.querySelector('.application-control');
    if (panel && !panel.querySelector('.kotora-close-panel')) {
      const close = document.createElement('button'); close.className = 'kotora-close-panel'; close.type = 'button';
      close.textContent = 'Đóng'; close.setAttribute('aria-label', 'Đóng camera, chat và ghi chú');
      close.addEventListener('click', () => { side?.click(); side?.focus(); }); panel.append(close);
    }
    for (const node of player.querySelectorAll('button')) {
      const original = node.getAttribute('aria-label') || node.title;
      if (labels[original]) { node.setAttribute('aria-label', labels[original]); node.title = labels[original]; }
    }
    for (const bar of player.querySelectorAll('.vjs-control-bar')) {
      for (const direction of ['back', 'forward']) {
        if (bar.querySelector(`.skip-${direction}[data-kotora-seek="5"]`)) continue;
        const original = bar.querySelector(`.skip-${direction}`);
        if (!original) continue;
        const button = original.cloneNode(true); button.dataset.kotoraSeek = '5';
        if (direction === 'back') original.after(button);
        else original.before(button);
      }
    }
    for (const button of player.querySelectorAll('.vjs-seek-button')) {
      const step = button.dataset.kotoraSeek === '5' ? 5 : 10;
      const label = `${button.classList.contains('skip-back') ? 'Lùi' : 'Tiến'} ${step} giây`;
      button.setAttribute('aria-label', label); button.title = label;
      const description = button.querySelector('.vjs-control-text');
      if (description && description.textContent !== label) description.textContent = label;
      if (!button.querySelector('.kotora-seek-seconds')) {
        const seconds = document.createElement('span'); seconds.className = 'kotora-seek-seconds';
        seconds.textContent = String(step); seconds.setAttribute('aria-hidden', 'true'); button.append(seconds);
      }
      button.querySelector('.kotora-seek-seconds').textContent = String(step);
    }
    for (const node of player.querySelectorAll('img.logo')) {
      if (node.getAttribute('src') !== logo) { node.src = logo; node.alt = 'Kotora'; }
    }
    for (const node of player.querySelectorAll('.application-icon')) {
      node.setAttribute('role', 'button'); node.setAttribute('tabindex', '0');
      node.setAttribute('aria-label', node.querySelector('.icon-chat') ? 'Chat lớp học' : 'Ghi chú chung');
      if (!node.dataset.kotoraKeyboard) {
        node.dataset.kotoraKeyboard = 'true';
        node.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); node.click(); } });
      }
    }
    if (!initialized.has(player)) { initialized.add(player); if (mobile.matches && side && !player.classList.contains('hidden-section')) side.click(); }
  }
  // The bundled DarkReader proxy throws on theme changes; use native CSS tokens instead.
  function handleControlClick(event) {
    const seek = event.target.closest('.vjs-seek-button');
    if (seek) {
      event.preventDefault(); event.stopImmediatePropagation();
      const video = seek.closest('.video-js')?.querySelector('video');
      if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
      const step = seek.dataset.kotoraSeek === '5' ? 5 : 10;
      const seconds = seek.classList.contains('skip-back') ? -step : step;
      video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + seconds));
      return;
    }
    const rateRoot = event.target.closest('.vjs-playback-rate');
    const rate = !event.target.closest('.vjs-menu') && (rateRoot?.matches('button') ? rateRoot : rateRoot?.querySelector('button'));
    if (rate) {
      event.preventDefault(); event.stopImmediatePropagation();
      const open = rate.parentElement.toggleAttribute('data-kotora-open');
      rate.setAttribute('aria-expanded', String(open));
      return;
    }
    for (const menu of document.querySelectorAll('[data-kotora-open]')) {
      menu.removeAttribute('data-kotora-open');
      menu.querySelector('button')?.setAttribute('aria-expanded', 'false');
    }
    const button = event.target.closest('.top-bar .right button');
    if (!button?.querySelector('.icon-dark, .icon-light')) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const dark = document.documentElement.toggleAttribute('data-kotora-dark');
    button.setAttribute('aria-pressed', String(dark));
    button.querySelector('span').className = dark ? 'icon-light' : 'icon-dark';
  }
  document.addEventListener('click', handleControlClick, true);
  document.addEventListener('touchend', event => {
    if (event.target.closest('.vjs-seek-button') || (event.target.closest('.vjs-playback-rate') && !event.target.closest('.vjs-menu'))) handleControlClick(event);
  }, { capture: true, passive: false });
  document.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.closest('.vjs-seek-button')) handleControlClick(event);
  }, true);
  document.addEventListener('keyup', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.closest('.vjs-seek-button')) {
      event.preventDefault(); event.stopImmediatePropagation();
    }
  }, true);
  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return; scheduled = true;
    requestAnimationFrame(() => { scheduled = false; observer.disconnect(); update(); observe(); });
  });
  function observe() { observer.observe(document.getElementById('root') || document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'title'] }); }
  update(); observe();
})();
