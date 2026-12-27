// How the room plays, shared by both games: talk to this device, or no mic at all (a referee
// taps Got it in Rapid Fire, a scorekeeper types guesses in Vibe Guess).
//   PlayMode.get()               'voice' | 'referee' | null (not chosen yet on this device)
//   PlayMode.voice()             false only when the room picked the no-mic mode
//   PlayMode.ensure(game, go)    first time: opens the chooser and calls go() once a mode is picked;
//                                afterwards calls go() straight away (still inside the user's tap)
//   PlayMode.open(game, go?)     opens the chooser (the bar button)
//   PlayMode.mountButton(btn, game)  labels a bar button with the current mode; a click opens the chooser
// The chooser runs a real mic check ("say hello"): TV browsers often expose SpeechRecognition but
// fail the moment it starts, so only hearing words proves voice works. Fires `playmodechange`.
//
// It also hosts the bridge for the Party Games TV app (tv/android): when the app injects
// window.PartyTV, Android's speech recognition and text-to-speech stand in for the Web Speech
// API, so the games run unchanged and the remote's mic button acts as the talk button (`tvtalk`).
(() => {
  const KEY = 'pg-play-mode';
  const STR = {
    'en-US': {
      btn: { voice: 'Play mode: 🎤 Mic', referee: 'Play mode: ✋ No mic', none: 'Play mode: choose' },
      title: 'How is everyone playing?',
      sub: "Let's check this device's microphone first. It takes about 3 seconds.",
      test: '🎤 Test the mic', retest: '🎤 Test again',
      say: '🎙️ Say “hello” now…', allow: 'Allow the microphone if the browser asks.',
      ok: (t) => `✅ Heard “${t}”. Voice works on this device.`,
      quiet: "🤫 The mic is on but didn't hear words. Speak up or come closer, then test again.",
      blocked: '🚫 The microphone is blocked. Allow it from the address bar, then test again.',
      nomic: '🔇 No microphone on this device. Use the no-mic mode.',
      unsupported: "🚫 This browser can't turn speech into text (most TV browsers can't). Use the no-mic mode.",
      service: "🌐 The speech service didn't answer. Check the internet and test again, or use the no-mic mode.",
      language: "🚫 This browser can't recognise Telugu speech. Try Chrome, switch to English, or use the no-mic mode.",
      tv: "📺 This looks like a TV browser. Most can't listen, so the no-mic mode is the safe pick.",
      rec: 'Recommended', picked: 'Selected',
      voiceT: 'Talk to this device',
      voiceB: 'Tap the talk button and say the answer. Simplest. Best when players can come close to this device.',
      ref: {
        rapid: { t: 'Referee mode (no mic)', b: 'Teams shout answers out loud. One person taps Got it ✓ or Skip →. Nothing to set up, never breaks.' },
        vibe: { t: 'Scorekeeper mode (no mic)', b: 'Players shout guesses out loud. One person types what they hear. Nothing to set up, never breaks.' },
      },
      setupsQ: 'Playing on a TV? Which setup works best',
      setups: [
        ['💻', '<b>Laptop on the TV (HDMI cable):</b> the laptop listens, so players come close to it. A USB or Bluetooth speakerphone mic reaches the whole room.'],
        ['📱', "<b>Phone cast to the TV:</b> the phone listens, not the TV. Pass it to whoever is answering, or pick the no-mic mode."],
        ['📺', "<b>The TV's own browser:</b> usually has no mic for websites. Pick the no-mic mode and use the remote."],
      ],
      close: 'Close',
    },
    'te-IN': {
      btn: { voice: 'ఆడే విధానం: 🎤 మైక్', referee: 'ఆడే విధానం: ✋ మైక్ లేదు', none: 'ఆడే విధానం: ఎంచుకోండి' },
      title: 'అందరూ ఎలా ఆడుతున్నారు?',
      sub: 'ముందు ఈ పరికరం మైక్ పనిచేస్తుందో చూద్దాం. దాదాపు 3 సెకన్లు పడుతుంది.',
      test: '🎤 మైక్ పరీక్షించు', retest: '🎤 మళ్ళీ పరీక్షించు',
      say: '🎙️ ఇప్పుడు “హలో” అనండి…', allow: 'బ్రౌజర్ అడిగితే మైక్రోఫోన్‌కి అనుమతి ఇవ్వండి.',
      ok: (t) => `✅ “${t}” వినిపించింది. ఈ పరికరంలో వాయిస్ పనిచేస్తుంది.`,
      quiet: '🤫 మైక్ ఆన్‌లో ఉంది కానీ మాటలు వినిపించలేదు. గట్టిగా లేదా దగ్గరగా వచ్చి మళ్ళీ పరీక్షించండి.',
      blocked: '🚫 మైక్రోఫోన్ బ్లాక్ అయింది. అడ్రస్ బార్‌లో అనుమతి ఇచ్చి మళ్ళీ పరీక్షించండి.',
      nomic: '🔇 ఈ పరికరంలో మైక్రోఫోన్ లేదు. మైక్ లేని మోడ్ వాడండి.',
      unsupported: '🚫 ఈ బ్రౌజర్ మాటను అక్షరాలుగా మార్చలేదు (చాలా టీవీ బ్రౌజర్లు మార్చలేవు). మైక్ లేని మోడ్ వాడండి.',
      service: '🌐 స్పీచ్ సర్వీస్ స్పందించలేదు. ఇంటర్నెట్ చూసి మళ్ళీ పరీక్షించండి, లేదా మైక్ లేని మోడ్ వాడండి.',
      language: '🚫 ఈ బ్రౌజర్ తెలుగు మాటను గుర్తించలేదు. Chrome వాడండి, ఇంగ్లీష్‌కి మారండి, లేదా మైక్ లేని మోడ్ వాడండి.',
      tv: '📺 ఇది టీవీ బ్రౌజర్‌లా ఉంది. చాలా వాటికి వినే సౌకర్యం ఉండదు, కాబట్టి మైక్ లేని మోడ్ సురక్షితం.',
      rec: 'సిఫార్సు', picked: 'ఎంచుకున్నది',
      voiceT: 'ఈ పరికరంతో మాట్లాడండి',
      voiceB: 'మాట్లాడే బటన్ నొక్కి జవాబు చెప్పండి. చాలా సులభం. ఆటగాళ్లు ఈ పరికరం దగ్గరికి రాగలిగితే బాగుంటుంది.',
      ref: {
        rapid: { t: 'రెఫరీ మోడ్ (మైక్ లేదు)', b: 'జట్లు జవాబులు గట్టిగా అరుస్తాయి. ఒకరు సరైనది ✓ లేదా వదిలేయ్ → నొక్కుతారు. సెటప్ అక్కర్లేదు, ఎప్పుడూ ఆగదు.' },
        vibe: { t: 'స్కోర్‌కీపర్ మోడ్ (మైక్ లేదు)', b: 'ఆటగాళ్లు గట్టిగా చెబుతారు. ఒకరు విన్నది టైప్ చేస్తారు. సెటప్ అక్కర్లేదు, ఎప్పుడూ ఆగదు.' },
      },
      setupsQ: 'టీవీలో ఆడుతున్నారా? ఏ సెటప్ బాగుంటుంది',
      setups: [
        ['💻', '<b>టీవీకి ల్యాప్‌టాప్ (HDMI కేబుల్):</b> ల్యాప్‌టాప్ వింటుంది, కాబట్టి ఆటగాళ్లు దాని దగ్గరికి రావాలి. USB లేదా బ్లూటూత్ స్పీకర్‌ఫోన్ మైక్ గది మొత్తం వింటుంది.'],
        ['📱', '<b>ఫోన్‌ని టీవీకి కాస్ట్ చేస్తే:</b> టీవీ కాదు, ఫోనే వింటుంది. జవాబు చెప్పేవారికి ఫోన్ ఇవ్వండి, లేదా మైక్ లేని మోడ్ ఎంచుకోండి.'],
        ['📺', '<b>టీవీ సొంత బ్రౌజర్:</b> సాధారణంగా వెబ్‌సైట్లకు మైక్ ఉండదు. మైక్ లేని మోడ్ ఎంచుకుని రిమోట్ వాడండి.'],
      ],
      close: 'మూసివేయి',
    },
  };
  const T = () => STR[window.Shell ? Shell.getLang() : 'en-US'] || STR['en-US'];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const looksLikeTv = /Web0S|webOS|Tizen|SMART-TV|SmartTV|HbbTV|BRAVIA|AFT[A-Z]|CrKey|Android TV|GoogleTV/i.test(navigator.userAgent);

  if (window.PartyTV) installTvBridge();
  const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;

  const get = () => { try { const m = localStorage.getItem(KEY); return m === 'voice' || m === 'referee' ? m : null; } catch { return null; } };
  function set(m) {
    try { localStorage.setItem(KEY, m); } catch {}
    window.track?.('play_mode', { mode: m, check: check.result || 'untested' });
    window.dispatchEvent(new CustomEvent('playmodechange', { detail: m }));
  }
  const voice = () => get() !== 'referee';

  /* ---------- mic check ---------- */
  // result: ok | quiet | blocked | nomic | unsupported | service | language (null = not run yet)
  const check = { result: null, heard: '', running: false };
  // Without asking for anything: no SpeechRecognition at all, or no microphone plugged in.
  async function precheck() {
    if (!SR()) { check.result = 'unsupported'; return; }
    try {
      const devs = await navigator.mediaDevices?.enumerateDevices?.();
      // Some browsers list nothing at all before permission, so only a non-empty list counts;
      // and a real check that started meanwhile always wins.
      if (devs?.length && !devs.some((d) => d.kind === 'audioinput') && !check.result && !check.running) check.result = 'nomic';
    } catch {}
  }
  function runCheck(onUpdate) {
    const Rec = SR();
    if (!Rec) { check.result = 'unsupported'; onUpdate(); return; }
    if (check.running) return;
    check.running = true; check.result = null; check.heard = '';
    const lang = window.Shell ? Shell.getLang() : 'en-US';
    const rec = new Rec();
    rec.lang = lang; rec.continuous = true; rec.interimResults = true;
    let audio = false, done = false, timer = null;
    const finish = (res) => {
      if (done) return; done = true; check.running = false;
      clearTimeout(timer); check.result = res;
      try { rec.abort(); } catch {}
      onUpdate();
    };
    const wait = (ms, res) => { clearTimeout(timer); timer = setTimeout(() => finish(res()), ms); };
    rec.onaudiostart = () => { audio = true; onUpdate('say'); wait(7000, () => 'quiet'); };
    rec.onresult = (e) => {
      const t = [...e.results].map((r) => r[0].transcript).join(' ').trim();
      if (t) { check.heard = t; finish('ok'); }
    };
    rec.onerror = (e) => finish({
      'not-allowed': 'blocked', 'service-not-allowed': audio ? 'blocked' : 'unsupported', 'audio-capture': 'nomic',
      'no-speech': 'quiet', network: 'service', 'language-not-supported': 'language',
    }[e.error] || (audio ? 'quiet' : 'unsupported'));
    rec.onend = () => finish(audio ? 'quiet' : 'unsupported');
    // The permission prompt can take a while to answer; after that, 7 s to hear a word.
    wait(20000, () => (audio ? 'quiet' : 'blocked'));
    onUpdate('allow');
    try { rec.start(); } catch { finish('unsupported'); }
  }

  /* ---------- chooser dialog ---------- */
  let dlg = null, game = 'rapid', after = null;
  const voiceOk = () => !['unsupported', 'nomic'].includes(check.result);
  function recommended() {
    if (check.result === 'ok') return 'voice';
    if (check.result && check.result !== 'quiet') return 'referee';
    return looksLikeTv && !window.PartyTV ? 'referee' : null;
  }
  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'fb-dialog pm-dialog';
    dlg.innerHTML = `
      <form method="dialog" class="fb-form pm-form">
        <h2 class="fb-title"></h2>
        <p class="fb-sub pm-sub"></p>
        <div class="pm-check"><button type="button" class="fb-btn pm-test"></button><p class="pm-status" aria-live="polite"></p></div>
        <div class="pm-options">
          <button type="button" class="pm-opt" data-mode="voice"><span class="pm-ic">🎤</span><span class="pm-txt"><b></b><small></small></span><em class="pm-badge"></em></button>
          <button type="button" class="pm-opt" data-mode="referee"><span class="pm-ic">✋</span><span class="pm-txt"><b></b><small></small></span><em class="pm-badge"></em></button>
        </div>
        <details class="pm-setups"><summary></summary><ul></ul></details>
        <div class="fb-actions"><button class="fb-close" value="close"></button></div>
      </form>`;
    document.body.appendChild(dlg);
    dlg.querySelector('.pm-test').onclick = () => runCheck(render);
    dlg.querySelectorAll('.pm-opt').forEach((b) => { b.onclick = () => choose(b.dataset.mode); });
    dlg.addEventListener('close', () => { after = null; });
  }
  function render(phase) {
    const t = T(), q = (s) => dlg.querySelector(s);
    q('.fb-title').textContent = t.title;
    q('.pm-sub').textContent = t.sub;
    const st = q('.pm-status');
    st.textContent = phase === 'say' ? t.say : phase === 'allow' ? t.allow
      : check.result === 'ok' ? t.ok(check.heard) : check.result ? t[check.result] : looksLikeTv && !window.PartyTV ? t.tv : '';
    st.className = 'pm-status' + (check.result === 'ok' ? ' good' : check.result && check.result !== 'ok' ? ' bad' : '');
    const test = q('.pm-test');
    test.textContent = check.result ? t.retest : t.test;
    test.disabled = check.running;
    test.hidden = !SR();
    const rec = recommended(), cur = get(), ref = t.ref[game] || t.ref.rapid;
    for (const b of dlg.querySelectorAll('.pm-opt')) {
      const m = b.dataset.mode, isVoice = m === 'voice';
      b.querySelector('b').textContent = isVoice ? t.voiceT : ref.t;
      b.querySelector('small').textContent = isVoice ? t.voiceB : ref.b;
      b.disabled = isVoice && !voiceOk();
      b.classList.toggle('rec', m === rec);
      b.setAttribute('aria-pressed', m === cur);
      b.querySelector('.pm-badge').textContent = m === rec ? t.rec : m === cur ? t.picked : '';
    }
    q('.pm-setups summary').textContent = t.setupsQ;
    q('.pm-setups ul').innerHTML = t.setups.map(([ic, html]) => `<li><span>${ic}</span><span>${html}</span></li>`).join('');
    q('.fb-close').textContent = t.close;
  }
  function choose(m) {
    const go = after; after = null;
    set(m);
    dlg.close();
    if (go) go();
  }
  async function open(g, go) {
    if (!dlg) build();
    game = g || game; after = go || null;
    render();
    if (!dlg.open) dlg.showModal();
    if (!check.result) { await precheck(); render(); }
    dlg.querySelector('.pm-test:not([hidden])')?.focus();
  }
  function ensure(g, go) {
    if (get()) return go();
    open(g, go);
  }
  function mountButton(btn, g) {
    if (!btn) return;
    btn.classList.add('pm-modebtn');
    const label = () => { const t = T(); btn.textContent = t.btn[get() || 'none']; };
    label();
    btn.addEventListener('click', () => open(g));
    window.addEventListener('playmodechange', label);
    window.addEventListener('langchange', () => setTimeout(label));
  }
  window.addEventListener('langchange', () => { if (dlg?.open) setTimeout(render); });

  /* ---------- Party Games TV app bridge ---------- */
  function installTvBridge() {
    const tv = window.PartyTV;
    document.documentElement.classList.add('tv-app');
    // Speech recognition: one Android session per start(); the games restart on end while
    // the talk button is on, exactly as they do with the browser's recogniser.
    if (tv.canListen()) {
      const recs = new Map();
      let nextId = 0;
      class TvRecognition {
        constructor() { this.lang = 'en-US'; this.continuous = false; this.interimResults = false; this.id = ++nextId; }
        start() { recs.set(this.id, this); tv.startListening(this.id, this.lang); }
        stop() { tv.stopListening(this.id); }
        abort() { tv.stopListening(this.id); }
      }
      window.PartyTV_sr = (id, type, data) => {
        const r = recs.get(id);
        if (!r) return;
        if (type === 'result') {
          if (!data.final && !r.interimResults) return;
          const alt = Object.assign([{ transcript: data.transcript, confidence: 1 }], { isFinal: data.final });
          r.onresult?.({ resultIndex: 0, results: [alt] });
        } else if (type === 'error') r.onerror?.({ error: data.error });
        else if (type === 'end') { recs.delete(id); r.onend?.({}); }
        else r['on' + type]?.({});
      };
      window.SpeechRecognition = window.webkitSpeechRecognition = TvRecognition;
    } else {
      window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
    }
    // Host voice through Android text-to-speech (WebView has no speechSynthesis of its own).
    const queue = new Map();
    let nextU = 0, voices = [];
    const loadVoices = () => { try { voices = JSON.parse(tv.voices()); } catch { voices = []; } };
    const synth = {
      speaking: false, pending: false, paused: false, onvoiceschanged: null,
      getVoices() { if (!voices.length) loadVoices(); return voices; },
      speak(u) {
        const id = ++nextU;
        queue.set(id, u); synth.speaking = true;
        tv.speak(id, String(u.text || ''), u.lang || '', u.voice?.name || '', Number(u.rate) || 1);
      },
      cancel() {
        tv.stopSpeaking();
        const pending = [...queue.values()]; queue.clear(); synth.speaking = false;
        pending.forEach((u) => u.onend?.({}));
      },
      pause() {}, resume() {},
      addEventListener(type, fn) { if (type === 'voiceschanged') synth.onvoiceschanged = fn; },
    };
    window.PartyTV_tts = (id, type) => {
      const u = queue.get(id);
      if (!u) return;
      queue.delete(id); synth.speaking = queue.size > 0;
      (type === 'end' ? u.onend : u.onerror)?.({});
    };
    window.PartyTV_voices = () => { loadVoices(); synth.onvoiceschanged?.(); };
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.voice = null; this.rate = 1; this.pitch = 1; this.volume = 1; } };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    // D-pad: arrows move focus to the nearest control in that direction (centre/OK clicks it).
    document.addEventListener('keydown', (e) => {
      const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      const a = document.activeElement;
      if (!dir || e.defaultPrevented) return;
      if (a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.value && dir[0]))) return;   // left/right move the caret
      const all = [...document.querySelectorAll('a[href], button:not([disabled]), select:not([disabled]), input:not([disabled]):not([type=hidden]), textarea, summary, [tabindex]:not([tabindex="-1"])')]
        .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && (!document.querySelector('dialog[open]') || el.closest('dialog[open]')));
      const box = (el) => el.getBoundingClientRect();
      if (!a || a === document.body || !all.includes(a)) {
        const first = all.find((el) => el.classList.contains('primary')) || all[0];
        if (first) { e.preventDefault(); first.focus(); }
        return;
      }
      const r = box(a), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let best = null, bestScore = Infinity;
      for (const el of all) {
        if (el === a) continue;
        const b = box(el), dx = b.left + b.width / 2 - cx, dy = b.top + b.height / 2 - cy;
        const along = dx * dir[0] + dy * dir[1], across = Math.abs(dx * dir[1] + dy * dir[0]);
        if (along <= 4) continue;
        const score = along + across * 2.5;
        if (score < bestScore) { bestScore = score; best = el; }
      }
      if (best) { e.preventDefault(); best.focus(); best.scrollIntoView({ block: 'nearest' }); }
    });
  }

  window.PlayMode = { get, voice, ensure, open, mountButton };
})();
