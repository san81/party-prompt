// Phones as extra mics, for the main screen of any game. Optional by design: the game keeps
// its own mic or no-mic mode, and a phone that drops changes nothing else.
//   Phones.mount(btn, { game, onSay, onConfirm })
//       btn opens the dialog (QR code + room code + who is connected).
//       onSay({ pid, name, seat, text }) fires for words from a phone that may answer now;
//       onConfirm({ pid, name, seat, yes }) for a phone's tap on "Did you mean…?".
//   Phones.update(state)   what the phones show; call whenever it may have changed (sent only on change)
//       { title, seats: [{ id, name, color? }], seatQ, seatIsPlayer?, prompt, confirm: text | null,
//         talk: { who: 'turn' | 'any' | 'none', seats: [ids] } }
//       who 'turn': only phones on the listed seats may answer (Rapid Fire's team, Vibe's player).
//       who 'any': every phone may answer; the game gets the seat so it can credit the first right one.
//       seatIsPlayer: each seat is one person (Vibe's players), so the phone doesn't ask for a name.
//   Phones.reply(from, tone, text)   tell the phone that sent `from` how its guess went (good | bad | ask)
// The server (lib/rooms.js) only relays; this file applies the talk rule before the game sees a word.
(() => {
  const KEY = 'pg-room';   // sessionStorage: { code, key }, so a reload or the other game keeps the room
  const STR = {
    'en-US': {
      btn: '📱 Phones', btnN: (n) => `📱 ${n} ${n === 1 ? 'phone' : 'phones'}`,
      title: '📱 Phones as mics',
      sub: 'Optional. Players scan this with their phone camera and talk into their own phone. If a phone drops, the game carries on with this screen.',
      orType: (host) => `Or open ${host}/join and type the code`,
      starting: 'Opening a room…', failed: "Couldn't open a room. Check the internet and try again.", retry: 'Try again',
      local: "Phones can't open “localhost”. To play with phones, use the live site.",
      insecure: 'Phones only allow the mic on https:// sites. Use the live site to play with phones.',
      none: 'No phones yet.', offline: 'offline', noSeat: 'no team picked yet',
      turn: 'Only phones of the team or player whose turn it is can answer.',
      any: 'Any phone can answer. The first right answer wins.',
      phone: (i) => `Phone ${i}`,
      stop: 'Turn off phone mics', close: 'Close', notTurn: "Not your turn yet",
    },
    'te-IN': {
      btn: '📱 ఫోన్లు', btnN: (n) => `📱 ${n} ఫోన్${n === 1 ? '' : 'లు'}`,
      title: '📱 ఫోన్లే మైక్‌లు',
      sub: 'ఇది ఐచ్ఛికం. ఆటగాళ్లు ఫోన్ కెమెరాతో దీన్ని స్కాన్ చేసి తమ ఫోన్‌లోనే మాట్లాడతారు. ఏ ఫోన్ కనెక్షన్ పోయినా, ఆట ఈ తెరతో కొనసాగుతుంది.',
      orType: (host) => `లేదా ${host}/join తెరిచి కోడ్ టైప్ చేయండి`,
      starting: 'రూమ్ తెరుస్తున్నాం…', failed: 'రూమ్ తెరవలేకపోయాం. ఇంటర్నెట్ చూసి మళ్ళీ ప్రయత్నించండి.', retry: 'మళ్ళీ ప్రయత్నించు',
      local: 'ఫోన్లు “localhost” తెరవలేవు. ఫోన్లతో ఆడాలంటే లైవ్ సైట్ వాడండి.',
      insecure: 'ఫోన్లు https:// సైట్లలో మాత్రమే మైక్ అనుమతిస్తాయి. ఫోన్లతో ఆడాలంటే లైవ్ సైట్ వాడండి.',
      none: 'ఇంకా ఫోన్లు లేవు.', offline: 'ఆఫ్‌లైన్', noSeat: 'జట్టు ఇంకా ఎంచుకోలేదు',
      turn: 'ఎవరి వంతో ఆ జట్టు లేదా ఆటగాడి ఫోన్లు మాత్రమే జవాబు చెప్పగలవు.',
      any: 'ఏ ఫోన్ అయినా జవాబు చెప్పవచ్చు. ముందు సరైన జవాబు చెప్పినవారు గెలుస్తారు.',
      phone: (i) => `ఫోన్ ${i}`,
      stop: 'ఫోన్ మైక్‌లు ఆపు', close: 'మూసివేయి', notTurn: 'ఇంకా మీ వంతు కాదు',
    },
  };
  const T = () => STR[window.Shell ? Shell.getLang() : 'en-US'] || STR['en-US'];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || null; } catch { return null; } };
  const store = (v) => { try { v ? sessionStorage.setItem(KEY, JSON.stringify(v)) : sessionStorage.removeItem(KEY); } catch {} };
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || r.status), { status: r.status }); return j; });

  let opts = { game: '', onSay() {}, onConfirm() {} };
  let room = load(), es = null, phones = [], state = {}, sent = '', status = 'off', btn = null, dlg = null, retryTimer = null;

  /* ---------- room connection ---------- */
  async function start() {
    clearTimeout(retryTimer);
    status = 'starting'; render();
    try {
      room = await post('/api/room/create', room || {});
      store(room);
      connect();
    } catch {
      status = 'failed'; render();
    }
  }
  function connect() {
    es?.close();
    es = new EventSource(`/api/room/host?code=${encodeURIComponent(room.code)}&key=${encodeURIComponent(room.key)}`);
    es.onopen = () => {
      if (status !== 'on') window.track?.('phones_on', { game: opts.game });
      status = 'on'; sent = ''; push(); render();
    };
    es.addEventListener('phones', (e) => {
      const before = phones.filter((p) => p.online).length;
      phones = JSON.parse(e.data);
      if (phones.filter((p) => p.online).length > before) window.track?.('phone_joined', { game: opts.game, phones: phones.length });
      render();
    });
    es.addEventListener('msg', (e) => onMsg(JSON.parse(e.data)));
    // A closed stream means the room is gone (server restart): open it again with the same code.
    es.onerror = () => { if (es.readyState === EventSource.CLOSED) { status = 'starting'; render(); retryTimer = setTimeout(start, 2000); } };
  }
  async function stop() {
    clearTimeout(retryTimer);
    es?.close(); es = null;
    if (room) post('/api/room/close', room).catch(() => {});
    room = null; store(null); phones = []; status = 'off'; sent = '';
    render();
  }

  /* ---------- what the phones may do ---------- */
  const talk = () => state.talk || { who: 'none', seats: [] };
  function mayAnswer(p) {
    const t = talk();
    return t.who === 'any' || (t.who === 'turn' && p && p.seat !== null && (t.seats || []).includes(p.seat));
  }
  function onMsg({ pid, type, data }) {
    const p = phones.find((x) => x.pid === pid);
    const from = { pid, name: p?.name || '', seat: p?.seat ?? null };
    if (!mayAnswer(p)) { if (type === 'say') reply(from, 'bad', T().notTurn); return; }
    if (type === 'say' && data.text) opts.onSay({ ...from, text: data.text });
    else if (type === 'confirm') opts.onConfirm({ ...from, yes: Boolean(data.yes) });
  }
  function push() {
    if (status !== 'on' || !room) return;
    const lang = window.Shell ? Shell.getLang() : 'en-US';
    const body = { game: opts.game, lang, speech: lang, ...state };
    const s = JSON.stringify(body);
    if (s === sent) return;
    sent = s;
    post('/api/room/push', { ...room, type: 'state', data: body }).catch(() => { sent = ''; });
  }
  function update(next) { state = next || {}; push(); if (dlg?.open) render(); }
  function reply(from, tone, text) {
    if (!from?.pid || status !== 'on') return;
    post('/api/room/push', { ...room, to: from.pid, type: 'reply', data: { tone, text: String(text).slice(0, 200) } }).catch(() => {});
  }

  /* ---------- dialog ---------- */
  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'fb-dialog ph-dialog';
    dlg.innerHTML = `
      <form method="dialog" class="fb-form">
        <h2 class="fb-title"></h2>
        <p class="fb-sub ph-sub"></p>
        <p class="ph-warn" hidden></p>
        <div class="ph-join">
          <div class="ph-qr" aria-hidden="true"></div>
          <div class="ph-codebox"><b class="ph-code"></b><small class="ph-url"></small></div>
        </div>
        <p class="ph-status"></p>
        <p class="ph-rule"></p>
        <ul class="ph-list"></ul>
        <div class="fb-actions"><button type="button" class="fb-close ph-stop"></button><button class="fb-send ph-close" value="close"></button></div>
      </form>`;
    document.body.appendChild(dlg);
    dlg.querySelector('.ph-stop').onclick = () => (status === 'failed' ? start() : stop().then(() => dlg.close()));
  }
  function render() {
    if (btn) {
      const n = phones.filter((p) => p.online).length;
      btn.textContent = status === 'on' && n ? T().btnN(n) : T().btn;
      btn.classList.toggle('ph-live', status === 'on');
    }
    if (!dlg?.open) return;
    const t = T(), q = (s) => dlg.querySelector(s);
    q('.fb-title').textContent = t.title;
    q('.ph-sub').textContent = t.sub;
    const local = /^(localhost|127\.|\[::1\])/.test(location.hostname), insecure = location.protocol !== 'https:' && !local;
    q('.ph-warn').hidden = !local && !insecure;
    q('.ph-warn').textContent = local ? t.local : insecure ? t.insecure : '';
    const on = status === 'on' && room;
    q('.ph-join').hidden = !on;
    if (on) {
      const url = `${location.origin}/join?r=${room.code}`;
      if (q('.ph-qr').dataset.url !== url) { q('.ph-qr').innerHTML = window.QR ? QR.svg(url) : ''; q('.ph-qr').dataset.url = url; }
      q('.ph-code').textContent = room.code;
      q('.ph-url').textContent = t.orType(location.host);
    }
    q('.ph-status').textContent = status === 'starting' ? t.starting : status === 'failed' ? t.failed : '';
    q('.ph-status').hidden = !q('.ph-status').textContent;
    const who = talk().who;
    q('.ph-rule').textContent = who === 'any' ? t.any : who === 'turn' || on ? t.turn : '';
    q('.ph-rule').hidden = !on;
    const seatName = (id) => (state.seats || []).find((s) => s.id === id)?.name;
    q('.ph-list').hidden = !on;
    q('.ph-list').innerHTML = !phones.length ? `<li class="ph-none">${esc(t.none)}</li>`
      : phones.map((p, i) => {
        const seat = seatName(p.seat), name = p.name || t.phone(i + 1);
        return `<li class="${p.online ? 'on' : ''}"><span class="ph-dot"></span><b>${esc(name)}</b><span>${esc(seat === name ? '' : seat || t.noSeat)}${p.online ? '' : ' · ' + esc(t.offline)}</span></li>`;
      }).join('');
    q('.ph-stop').textContent = status === 'failed' ? t.retry : t.stop;
    q('.ph-stop').hidden = status === 'off';
    q('.ph-close').textContent = t.close;
  }
  function open() {
    if (!dlg) build();
    if (!dlg.open) dlg.showModal();
    if (status === 'off') start(); else render();
  }

  function mount(button, o) {
    opts = { ...opts, ...o };
    btn = button;
    if (btn) btn.addEventListener('click', open);
    window.addEventListener('langchange', () => setTimeout(() => { render(); push(); }));
    if (room) start();   // this tab already had phones (a reload, or the other game): reconnect
    render();
  }

  window.Phones = { mount, update, reply, count: () => phones.filter((p) => p.online).length };
})();
