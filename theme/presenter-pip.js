(() => {
  'use strict';
  const api = window.documentPictureInPicture;
  if (!api || /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return;

  const control = document.createElement('button');
  control.id = 'kotora-camera-pip';
  control.type = 'button';
  control.style.cssText = 'position:fixed;z-index:18;transform:translateX(-50%);border:1px solid #ffffff60;background:#102d48;color:white;box-shadow:0 3px 10px #00142b40;padding:8px 14px;border-radius:20px;cursor:pointer;font:600 14px system-ui;max-width:90vw';
  let session;
  let popup;
  let opening = false;
  let manualOnly = false;
  let attempted = false;
  let error = false;

  function participants() {
    const people = [];
    for (const item of document.querySelectorAll('#cameraDock [data-test="webcamItem"], #cameraDock [data-test="webcamItemTalkingUser"]')) {
      const source = item.querySelector('video');
      const avatar = item.querySelector('[data-test="viewerAvatar"], [data-test="moderatorAvatar"]');
      if (source?.dataset.currentUserStream === 'true' || source?.dataset.localStream === 'true') continue;
      if (!source && !item.querySelector('[data-test="viewerAvatar"]')) continue;
      const name = item.querySelector('[data-test="dropdownWebcamButton"]')?.textContent.trim()
        || item.querySelector('[data-test="webcamOptionsMenuSqueezed"]')?.ariaLabel?.replace(/ Squeezed webcam view$/, '')
        || item.innerText.trim().split('\n').pop() || 'Học viên';
      const words = name.split(/\s+/);
      const initials = (words[0][0] + (words.length > 1 ? words.at(-1)[0] : '')).toUpperCase();
      const active = source?.srcObject?.getVideoTracks().some(t => t.readyState === 'live' && t.enabled)
        && getComputedStyle(source).visibility !== 'hidden' && source.getClientRects().length;
      people.push({
        item, name, initials, color: avatar?.style.backgroundColor || '#245dad',
        stream: active ? source.srcObject : null,
        talking: item.dataset.test === 'webcamItemTalkingUser',
      });
    }
    return people;
  }

  function makeTile(doc) {
    const tile = doc.createElement('section');
    const video = doc.createElement('video');
    video.autoplay = video.muted = video.playsInline = true;
    const badge = doc.createElement('i');
    badge.title = 'Camera đang tắt';
    badge.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M8 5h6a2 2 0 0 1 2 2v5l6-4v9l-3-2M16 16v1a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2"/></svg>';
    tile.append(video, doc.createElement('span'), doc.createElement('b'), badge);
    return tile;
  }

  let view;
  function createView(doc) {
    view = { page: 0, speaker: false, pinned: null, last: null };
    const bar = doc.createElement('nav');
    bar.innerHTML = `<button id="gallery">Lưới</button><button id="speaker">Người nói</button>
      <button id="unpin">Bỏ ghim</button><div id="pager"><button aria-label="Trang trước">‹</button>
      <output></output><button aria-label="Trang sau">›</button></div>`;
    bar.querySelector('#gallery').onclick = () => { view.speaker = false; view.pinned = null; render(); };
    bar.querySelector('#speaker').onclick = () => { view.speaker = true; view.pinned = null; render(); };
    bar.querySelector('#unpin').onclick = () => { view.pinned = null; render(); };
    const pager = bar.querySelector('#pager');
    pager.firstElementChild.onclick = () => { view.page--; render(); };
    pager.lastElementChild.onclick = () => { view.page++; render(); };
    doc.body.append(bar);
    doc.defaultView.addEventListener('resize', render);
    doc.addEventListener('keydown', e => {
      if (e.key === 'Escape' && view.pinned) {
        e.preventDefault();
        view.pinned = null;
        render();
      }
    });
  }

  function visiblePeople(doc, all) {
    const bar = doc.querySelector('nav');
    bar.hidden = all.length < 2;
    const find = ref => all.find(person => person.item === ref?.item && person.name === ref.name)
      || (ref && all.filter(person => person.name === ref.name).length === 1
        ? all.find(person => person.name === ref.name) : null);
    view.pinned = find(view.pinned);
    view.last = all.find(person => person.talking) || find(view.last) || all[0];
    const focus = view.pinned || (view.speaker && view.last);
    const maxCols = Math.max(1, Math.min(3, Math.floor(popup.innerWidth / 125)));
    const maxRows = Math.max(1, Math.min(3, Math.floor((popup.innerHeight - 36) / 86)));
    const size = maxCols * maxRows;
    const pages = Math.ceil(all.length / size);
    view.page = Math.max(0, Math.min(view.page, pages - 1));
    const pager = bar.querySelector('#pager');
    pager.hidden = !!focus || pages <= 1;
    pager.firstElementChild.disabled = view.page === 0;
    pager.lastElementChild.disabled = view.page >= pages - 1;
    pager.querySelector('output').textContent = (view.page + 1) + '/' + pages;
    bar.querySelector('#gallery').setAttribute('aria-pressed', String(!focus));
    bar.querySelector('#speaker').setAttribute('aria-pressed', String(!view.pinned && view.speaker));
    bar.querySelector('#unpin').hidden = !view.pinned;
    const people = focus ? [focus] : all.slice(view.page * size, (view.page + 1) * size);
    const cols = Math.min(maxCols, Math.ceil(Math.sqrt(people.length)));
    doc.querySelector('main').style.gridTemplateColumns =
      'repeat(' + Math.max(1, cols, Math.ceil(people.length / maxRows)) + ',minmax(0,1fr))';
    return people;
  }

  function render() {
    if (!popup || popup.closed) return;
    const doc = popup.document;
    const grid = doc.querySelector('main');
    const all = participants();
    const people = visiblePeople(doc, all);
    doc.querySelector('p').hidden = all.length > 0;
    while (grid.childElementCount > people.length) {
      grid.lastChild.firstChild.srcObject = null;
      grid.lastChild.remove();
    }
    people.forEach(({ name, initials, stream, color, talking }, i) => {
      if (!grid.children[i]) grid.append(makeTile(doc));
      const tile = grid.children[i];
      if (all.length > 1) {
        tile.tabIndex = 0;
        tile.setAttribute('role', 'button');
        tile.title = view.pinned ? 'Bỏ ghim' : 'Ghim ' + name;
        tile.setAttribute('aria-label', tile.title);
        tile.onclick = () => {
          view.pinned = view.pinned ? null : people[i];
          render();
        };
        tile.onkeydown = e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tile.click(); }
        };
      } else {
        tile.removeAttribute('role');
        tile.removeAttribute('aria-label');
        tile.removeAttribute('tabindex');
        tile.title = '';
        tile.onclick = tile.onkeydown = null;
      }
      const [video, caption, avatar] = tile.children;
      if (video.srcObject !== stream) video.srcObject = stream;
      tile.classList.toggle('live', !!stream && video.readyState >= 2);
      tile.classList.toggle('talking', talking);
      if (caption.textContent !== name) caption.textContent = caption.title = name;
      if (avatar.textContent !== initials) avatar.textContent = initials;
      avatar.style.backgroundColor = color;
    });
  }

  function label() {
    control.textContent = popup ? 'Đóng camera nổi' : error ? 'Thử mở lại camera nổi' : 'Mở camera nổi';
    control.setAttribute('aria-pressed', String(!!popup));
  }

  async function open(auto = false) {
    if (!session || opening || popup || api.window || (auto && (manualOnly || !session.safe))) return;
    const current = session;
    opening = true;
    try {
      const win = await api.requestWindow({ width: participants().length > 1 ? 440 : 288, height: participants().length > 1 ? 252 : 216, preferInitialWindowPlacement: true });
      if (session !== current) {
        win.close();
        return;
      }
      popup = win;
      error = false;
      win.addEventListener('pagehide', () => {
        if (popup !== win) return;
        popup = null;
        manualOnly = true;
        label();
      }, { once: true });
      const doc = win.document;
      doc.title = 'Kotora · Camera lớp học';
      const style = doc.createElement('style');
      style.textContent = `
        body{margin:0;background:#10151d;color:white;font:13px system-ui}
        main{height:100vh;overflow:hidden;display:grid;gap:4px;grid-auto-rows:minmax(0,1fr)}
        section{position:relative;container-type:size;min-height:0;background:linear-gradient(140deg,#263343,#1b2330);border-radius:10px;overflow:hidden}
        section.talking::after{content:"";position:absolute;inset:0;border:3px solid #79baff;border-radius:inherit}
        video{display:block;width:100%;height:100%;object-fit:contain}
        b{position:absolute;top:46%;left:50%;transform:translate(-50%,-50%);display:grid;place-items:center;width:min(78px,43cqmin);aspect-ratio:1;border-radius:50%;font-size:min(28px,16cqmin);font-weight:600}
        i{position:absolute;right:8px;top:8px;display:grid;place-items:center;width:28px;height:28px;background:#10151dbb;border-radius:50%}
        span{position:absolute;left:10px;bottom:8px;max-width:calc(100% - 30px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
        .live{background:#080e16}
        .live b,.live i{display:none}
        .live span{background:#000a;border-radius:6px;padding:3px 7px}
        @container (height < 115px){span{font-size:11px;left:5px;bottom:3px}i{top:3px;right:3px;width:20px;height:20px}b{top:40%}}
        body{display:flex;flex-direction:column;height:100vh;overflow:hidden}
        main{flex:1;min-height:0}
        nav,#pager{display:flex;align-items:center;gap:3px}
        [hidden]{display:none!important}
        nav{height:36px;flex:none;padding:0 5px}
        button{font:600 12px system-ui;white-space:nowrap;border:0;border-radius:8px;background:transparent;color:#cad5e3;height:28px;padding:0 8px;cursor:pointer}
        button:hover,section[role=button]:hover{box-shadow:inset 0 0 0 2px #93c5fd}
        button[aria-pressed=true],#unpin{background:#25476a;color:#cce4ff}
        #pager{margin-left:auto;font-size:12px;font-variant-numeric:tabular-nums}
        #pager button{font-size:21px;line-height:1;width:26px;padding:0}
        button:disabled{opacity:.35;cursor:default}
        section[role=button]{cursor:pointer;outline-offset:-3px}
        @media(max-width:255px){button{padding:0 4px;font-size:11px}#pager button{width:19px}nav,#pager{gap:1px}}
        p{position:absolute;inset:40% 0 auto;text-align:center}
      `;
      doc.head.append(style);
      const message = doc.createElement('p');
      message.textContent = 'Đang chờ học viên vào lớp';
      doc.body.replaceChildren(doc.createElement('main'), message);
      createView(doc);
      render();
    } catch {
      error = !auto;
    } finally {
      opening = false;
      label();
    }
  }

  control.onclick = () => {
    if (popup) return popup.close();
    if (!session) return;
    if (!session.safe && !window.confirm('Bạn đang chia sẻ cả màn hình hoặc chưa xác định được vùng chia sẻ. Học viên có thể thấy cửa sổ camera. Vẫn mở?')) return;
    open();
  };

  function stop() {
    if (!session) return;

    session = null;
    control.remove();
    popup?.close();
    popup = null;
    try { navigator.mediaSession.setActionHandler('enterpictureinpicture', null); } catch {}
  }

  function sync() {
    const marker = document.getElementById('screenshareVideo');
    const track = marker?.srcObject?.getVideoTracks()[0];
    if (!track || track.readyState !== 'live' || !document.querySelector('[data-test="stopScreenShare"]')) {
      // BBB replaces the local preview while the broadcast is connecting.
      if (session && performance.now() - session.seen > 850) stop();
      return;
    }
    const safe = ['browser', 'window'].includes(track.getSettings().displaySurface);
    if (safe !== session?.safe) {
      stop();
      session = { safe };
      manualOnly = attempted = error = false;

      label();
      document.body.append(control);
      if (safe) {
        try { navigator.mediaSession.setActionHandler('enterpictureinpicture', () => open(true)); } catch {}
      }
    }
    session.seen = performance.now();
    const box = marker.parentElement.getBoundingClientRect();
    control.style.left = (box.left + box.width / 2) + 'px';
    control.style.top = Math.max(8, box.bottom - 50) + 'px';
    if (safe && !attempted) {
      attempted = true;
      if (navigator.userActivation?.isActive) open(true);
    }
    render();
  }

  window.addEventListener('pagehide', stop);
  document.addEventListener('loadedmetadata', e => { if (e.target.id === 'screenshareVideo') sync(); }, true);
  setInterval(sync, 500);
})();
