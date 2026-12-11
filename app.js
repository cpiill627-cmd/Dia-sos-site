/* =========================================================
   Dia SOS — الموقع التفاعلي (بدون backend، بيانات تجريبية محلية فقط)
   ========================================================= */
(() => {
'use strict';

/* ---------- إعدادات قابلة للتبديل ----------
   لاستخدام المقطع الحقيقي: ضع ملفاً مرخّصاً/مسموحاً باستخدامه هنا:
   assets/audio/theme.mp3  (أو غيّر musicSrc). إذا لم يوجد الملف يعمل مقطع بديل تجريبي. */
const CONFIG = Object.assign({
  musicSrc: 'assets/audio/theme.mp3',
  trackTitle: 'Eternal Eclipse — Chronicles of a Hero'
}, window.DIASOS_CONFIG || {});

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const on = (el, ev, fn, o) => el && el.addEventListener(ev, fn, o);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pad = n => String(n).padStart(2, '0');
const fmtDate = d => `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
const fmtTime = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const store = {
  get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } }
};
const reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
const REDUCED = reduceMQ.matches;
if (REDUCED) document.body.classList.add('reduce-motion');
const ns = 'http://www.w3.org/2000/svg';

/* =========================================================
   مستوى الموسيقى + نبض الخلفية + الجسيمات
   ========================================================= */
let level = 0, kickV = 0;
const particleSets = [];

function Particles(canvas, { count = 40, color = '23,47,112', warm = false } = {}) {
  const ctx = canvas.getContext('2d');
  let w = 0, h = 0, dpr = 1, ps = [], visible = true;
  const rnd = (a, b) => a + Math.random() * (b - a);
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    w = canvas.width = Math.max(1, r.width * dpr);
    h = canvas.height = Math.max(1, r.height * dpr);
    ps = Array.from({ length: count }, () => ({
      x: rnd(0, w), y: rnd(0, h), r: rnd(1, 3.4) * dpr, vy: rnd(.1, .45) * dpr,
      vx: rnd(-.15, .15) * dpr, a: rnd(.15, .6), ph: rnd(0, 6.28), red: Math.random() < .18
    }));
  }
  resize();
  on(window, 'resize', resize);
  if ('IntersectionObserver' in window) new IntersectionObserver(e => { visible = e[0].isIntersecting; }).observe(canvas);
  const api = {
    draw(t) {
      if (!visible) return;
      ctx.clearRect(0, 0, w, h);
      const boost = 1 + level * 1.6 + kickV;
      for (const p of ps) {
        p.y -= p.vy * (REDUCED ? 0 : 1); p.x += p.vx + Math.sin(t / 2000 + p.ph) * .12 * dpr;
        if (p.y < -10) { p.y = h + 10; p.x = rnd(0, w); }
        const tw = .6 + .4 * Math.sin(t / 700 + p.ph);
        const col = p.red && !warm ? '215,25,53' : color;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4 * boost);
        g.addColorStop(0, `rgba(${col},${clamp(p.a * tw * (.9 + level), 0, 1)})`);
        g.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 4 * boost, 0, 6.283); ctx.fill();
      }
    }
  };
  particleSets.push(api);
  return api;
}

let analyser = null, freq = null;
function tick(t) {
  let raw = 0;
  if (analyser && Music.isPlaying()) {
    analyser.getByteFrequencyData(freq);
    let s = 0; const n = 24; for (let i = 0; i < n; i++) s += freq[i];
    raw = clamp((s / n / 255) * 2.1, 0, 1);
  }
  level = level * .86 + raw * .14;
  kickV *= .93;
  const pv = clamp(level + kickV, 0, 1);
  document.documentElement.style.setProperty('--pulse', pv.toFixed(3));
  if (!document.hidden) particleSets.forEach(p => p.draw(t));
  requestAnimationFrame(tick);
}

/* =========================================================
   مشغّل الموسيقى
   ========================================================= */
const Music = (() => {
  const audio = new Audio();
  audio.loop = true; audio.preload = 'none'; audio.crossOrigin = 'anonymous';
  let ctx = null, master = null, srcNode = null;
  let mode = 'idle';        // idle | file | synth
  let playing = false, muted = false, vol = 60, missing = null; // missing: true/false/null(unknown)
  let synth = null, chordTimer = null, melodyTimer = null;
  const pref = store.get('dia_music') || {};
  if (typeof pref.vol === 'number') vol = pref.vol;
  if (typeof pref.muted === 'boolean') muted = pref.muted;

  const el = { player: $('#player'), play: $('#plPlay'), title: $('#plTitle'), status: $('#plStatus'), mute: $('#plMute'), vol: $('#plVol'), mini: $('#plMini') };
  const useOf = (btn, id) => { const u = $('use', btn); if (u) u.setAttribute('href', '#' + id); };
  const save = () => store.set('dia_music', { vol, muted, playing });

  function effVol() { return muted ? 0 : Math.pow(vol / 100, 1.6) * .9; }
  function applyVol() { if (master && ctx) master.gain.setTargetAtTime(effVol(), ctx.currentTime, .08); }

  function render(err) {
    el.player.dataset.state = err ? 'error' : playing ? 'playing' : (mode === 'idle' ? 'idle' : 'paused');
    useOf(el.play, playing ? 'i-pause' : 'i-play');
    el.play.setAttribute('aria-label', playing ? 'إيقاف مؤقت للموسيقى' : 'تشغيل الموسيقى');
    useOf(el.mute, muted || vol === 0 ? 'i-mute' : 'i-volume');
    el.mute.setAttribute('aria-label', muted ? 'إلغاء كتم الصوت' : 'كتم الصوت');
    el.vol.value = vol;
    const placeholder = mode === 'synth' || missing === true;
    el.title.textContent = placeholder ? 'مقطع تجريبي بديل' : CONFIG.trackTitle;
    el.title.title = placeholder ? `ضع ملف ${CONFIG.musicSrc} المرخّص لاستبداله بـ ${CONFIG.trackTitle}` : CONFIG.trackTitle;
    el.status.textContent = err ? 'تعذّر تشغيل الصوت على هذا المتصفح'
      : playing ? 'تعمل الآن' + (placeholder ? ' • الملف الأصلي غير مضاف' : '')
      : mode === 'idle' ? 'متوقفة • اضغط تشغيل' : 'متوقفة مؤقتاً';
  }

  async function probe() {            // هل ملف الموسيقى موجود فعلاً؟
    if (location.protocol === 'file:') return;
    try {
      const r = await fetch(CONFIG.musicSrc, { method: 'HEAD', cache: 'no-store' });
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      missing = !(r.ok && (ct.startsWith('audio') || ct.includes('ogg') || ct.includes('octet-stream')));
    } catch { missing = null; }
    render();
  }

  function ensureCtx() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('no-webaudio');
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = effVol();
    analyser = ctx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = .8;
    freq = new Uint8Array(analyser.frequencyBinCount);
    master.connect(analyser); analyser.connect(ctx.destination);
    try { srcNode = ctx.createMediaElementSource(audio); srcNode.connect(master); } catch { srcNode = null; }
  }

  /* موسيقى بديلة مولّدة داخل المتصفح (لا تحتاج ملفاً ولا تنتهك حقوق أحد) */
  const CH = [
    [73.42, 146.83, 220, 293.66, 349.23, 440],
    [58.27, 116.54, 174.61, 233.08, 293.66, 349.23],
    [87.31, 174.61, 261.63, 349.23, 440, 523.25],
    [65.41, 130.81, 196, 261.63, 329.63, 392]
  ];
  function startSynth() {
    if (synth) return;
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 900; filt.Q.value = .7;
    const pg = ctx.createGain(); pg.gain.value = .16;
    filt.connect(pg); pg.connect(master);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = .08; lg.gain.value = 420; lfo.connect(lg); lg.connect(filt.frequency); lfo.start();
    const oscs = CH[0].map((f, i) => {
      const o = ctx.createOscillator(); o.type = i < 2 ? 'sawtooth' : 'triangle'; o.frequency.value = f; o.detune.value = (i % 2 ? 6 : -6);
      const g = ctx.createGain(); g.gain.value = i < 2 ? .35 : .5; o.connect(g); g.connect(filt); o.start(); return o;
    });
    let ci = 0;
    chordTimer = setInterval(() => {
      ci = (ci + 1) % CH.length;
      oscs.forEach((o, i) => o.frequency.setTargetAtTime(CH[ci][i], ctx.currentTime, 1.4));
    }, 7000);
    const bell = () => {
      if (!playing) return;
      const ch = CH[ci], f = ch[2 + Math.floor(Math.random() * 4)] * 2;
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f;
      const t = ctx.currentTime; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.18, t + .04); g.gain.exponentialRampToValueAtTime(.0008, t + 3.2);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 3.4);
    };
    melodyTimer = setInterval(bell, 2300);
    synth = { oscs };
  }

  async function play() {
    try {
      ensureCtx();
      if (ctx.state === 'suspended') await ctx.resume();
      if (mode === 'idle') {
        if (missing === true) { mode = 'synth'; }
        else {
          try { audio.src = CONFIG.musicSrc; await audio.play(); mode = 'file'; }
          catch { mode = 'synth'; missing = true; }
        }
      } else if (mode === 'file') { await audio.play(); }
      if (mode === 'synth') startSynth();
      playing = true; applyVol(); save(); render();
    } catch (e) {
      playing = false; render(true);
    }
  }
  function pause() {
    playing = false;
    if (mode === 'file') audio.pause();
    if (ctx && mode === 'synth') ctx.suspend();
    save(); render();
  }
  async function toggle() { if (playing) pause(); else await play(); }

  on(el.play, 'click', toggle);
  on(el.mute, 'click', () => { muted = !muted; if (!muted && vol === 0) vol = 40; applyVol(); save(); render(); });
  on(el.vol, 'input', e => { vol = +e.target.value; if (vol > 0) muted = false; applyVol(); save(); render(); });
  on(el.mini, 'click', () => el.player.classList.toggle('min'));
  if (window.innerWidth < 520) el.player.classList.add('min');
  on(document, 'keydown', e => { if (e.key === 'm' && !/input|textarea/i.test(e.target.tagName)) { /* اختصار: M لكتم الصوت */ muted = !muted; applyVol(); save(); render(); } });
  render(); probe();

  return {
    play, pause, toggle,
    isPlaying: () => playing,
    wantsMusic: () => !!pref.playing,
    kick: (v = .6) => { kickV = Math.max(kickV, v); }
  };
})();

/* =========================================================
   مقدمة سينمائية
   ========================================================= */
(function intro() {
  const box = $('#intro');
  if (!box) return;
  const done = () => {
    if (box.classList.contains('leave')) return;
    box.classList.add('leave');
    document.body.classList.remove('intro-active');
    store.set('dia_intro_seen', true);
    if (Music.wantsMusic()) Music.play();           // ضغطة المستخدم تسمح باستئناف تفضيله
    Music.kick(.5);
    setTimeout(() => { box.remove(); }, 1000);
    window.scrollTo(0, 0);
  };
  if (store.get('dia_intro_seen')) { box.remove(); document.body.classList.remove('intro-active'); return; }
  Particles($('#introCanvas'), { count: 46 });
  on($('#introStart'), 'click', done);
  on($('#introSkip'), 'click', done);
  on(document, 'keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('intro-active')) done(); });
  setTimeout(() => $('#introStart')?.focus({ preventScroll: true }), REDUCED ? 50 : 4300);
})();

/* =========================================================
   الشريط العلوي + الظهور + التنقل
   ========================================================= */
(function navAndReveal() {
  const nav = $('#nav'), links = $('#navLinks'), tg = $('#navToggle');
  const sc = () => nav.classList.toggle('scrolled', window.scrollY > 24);
  on(window, 'scroll', sc, { passive: true }); sc();
  on(tg, 'click', () => { const o = links.classList.toggle('open'); tg.setAttribute('aria-expanded', o); });
  $$('a', links).forEach(a => on(a, 'click', () => { links.classList.remove('open'); tg.setAttribute('aria-expanded', 'false'); }));
  on(document, 'keydown', e => { if (e.key === 'Escape') links.classList.remove('open'); });

  // تمييز القسم الحالي
  const map = {}; $$('a', links).forEach(a => { map[a.getAttribute('href').slice(1)] = a; });
  const secIO = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { $$('a', links).forEach(a => a.classList.remove('on')); (map[e.target.id])?.classList.add('on'); }
  }), { rootMargin: '-45% 0px -50% 0px' });
  ['home', 'about', 'demo', 'medical-card', 'team'].forEach(id => { const s = document.getElementById(id); if (s) secIO.observe(s); });

  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12, rootMargin: '0px 0px -6% 0px' });
  $$('.reveal').forEach(el => io.observe(el));
  window.__reveal = io;
})();

/* =========================================================
   الهيرو
   ========================================================= */
(function hero() {
  const scroller = $('#heroScroll'), img = scroller && $('img', scroller), phone = $('#heroPhone'), stage = $('#heroStage');
  function startScroll() {
    if (!img || REDUCED) return;
    const screen = scroller.parentElement.clientHeight, dist = Math.max(0, img.getBoundingClientRect().height - screen);
    if (dist < 10) return;
    scroller.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(0)', offset: .12 }, { transform: `translateY(${-dist}px)`, offset: .88 }, { transform: `translateY(${-dist}px)` }],
      { duration: 22000, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
  }
  if (img) { if (img.complete) startScroll(); else on(img, 'load', startScroll); }
  // مؤشر الإمالة
  if (stage && !REDUCED) {
    on(stage, 'pointermove', e => {
      const r = stage.getBoundingClientRect();
      phone.style.setProperty('--ry', (((e.clientX - r.left) / r.width) - .5) * 14 + 'deg');
      phone.style.setProperty('--rx', (-((e.clientY - r.top) / r.height - .5)) * 10 + 'deg');
    });
    on(stage, 'pointerleave', () => { phone.style.setProperty('--ry', '0deg'); phone.style.setProperty('--rx', '0deg'); });
    let ticking = false;
    on(window, 'scroll', () => {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => { const y = Math.min(window.scrollY, 800); stage.style.transform = `translateY(${y * .06}px)`; ticking = false; });
    }, { passive: true });
  }
  // قراءة توضيحية متحركة
  const g = $('#heroGlu'); const vals = [112, 124, 131, 118, 104, 97, 109];
  let cur = 112, i = 0;
  function tween(to) {
    const from = cur, t0 = performance.now(), d = 1400;
    (function step(t) { const p = clamp((t - t0) / d, 0, 1); cur = from + (to - from) * (1 - Math.pow(1 - p, 3)); g.textContent = Math.round(cur); if (p < 1) requestAnimationFrame(step); })(t0);
  }
  if (g && !REDUCED) setInterval(() => { i = (i + 1) % vals.length; tween(vals[i]); }, 3200);
})();

/* =========================================================
   QR تجريبي (نمط عشوائي ثابت — لا يحمل أي بيانات)
   ========================================================= */
function fakeQR(target, seed = 7) {
  const N = 25; let s = seed;
  const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const m = Array.from({ length: N }, () => Array.from({ length: N }, () => rnd() > .52));
  const finder = (x, y) => {
    for (let j = -1; j <= 7; j++) for (let i = -1; i <= 7; i++) {
      const xx = x + i, yy = y + j; if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue;
      const edge = i === 0 || i === 6 || j === 0 || j === 6, core = i >= 2 && i <= 4 && j >= 2 && j <= 4;
      m[yy][xx] = (i >= 0 && i <= 6 && j >= 0 && j <= 6) && (edge || core);
    }
  };
  finder(0, 0); finder(N - 7, 0); finder(0, N - 7);
  let d = '';
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (m[y][x]) d += `M${x} ${y}h1v1h-1z`;
  target.innerHTML = `<svg viewBox="-1 -1 ${N + 2} ${N + 2}" shape-rendering="crispEdges" aria-hidden="true"><path d="${d}" fill="#172F70"/></svg>`;
}
fakeQR($('#qrPreview')); fakeQR($('#qrModal'));

/* =========================================================
   المحاكاة التفاعلية داخل الهاتف
   ========================================================= */
(function demo() {
  const app = $('#app'); if (!app) return;
  const S = { glu: 112, readings: [], doses: [], safety: false, checkin: null };
  const stateOf = v => v < 70 ? 'low' : v > 180 ? 'high' : 'normal';
  const LBL = { low: 'منخفض', normal: 'طبيعي', high: 'مرتفع' };
  const MSG = {
    low: 'القراءة التوضيحية أقل من النطاق المعروض بالتطبيق (70–180 ملغ/دل). بالتطبيق الحقيقي تظهر الحالة بلون تنبيه، وتكون معلوماتك الطبية جاهزة لمن يساعدك. اتبع دائماً خطة علاجك وتعليمات طبيبك.',
    normal: 'القراءة التوضيحية ضمن النطاق المعروض بالتطبيق (70–180 ملغ/دل). يسجّلها التطبيق مع وقتها حتى تراجعها لاحقاً بالتقرير.',
    high: 'القراءة التوضيحية أعلى من النطاق المعروض بالتطبيق (70–180 ملغ/دل). يعرض التطبيق الحالة بلون تحذيري ويحفظ القراءة لتراجعها مع طبيبك.'
  };
  const SUB = { low: 'قبل الأكل / صائم • قراءة توضيحية', normal: 'قبل الأكل / صائم • قراءة توضيحية', high: 'قبل الأكل / صائم • قراءة توضيحية' };

  /* --- الشريحة + بطاقة السكر --- */
  const range = $('#gluRange');
  function waveFor(v) {
    const end = 56 - ((v - 20) / 380) * 52, pts = [];
    const base = [34, 28, 36, 26, 33, 30];
    for (let i = 0; i < 6; i++) { const x = i * 56; const k = i / 5; const y = base[i] * (1 - k * k) + end * (k * k); pts.push([x, y]); }
    pts.push([400, end]);
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], cx = (x0 + x1) / 2; d += ` C${cx} ${y0} ${cx} ${y1} ${x1} ${y1}`; }
    return d;
  }
  function renderGlucose(anim = true) {
    const v = S.glu, st = stateOf(v);
    $('#sliderOut').textContent = v; $('#gluVal').textContent = v;
    $('#gluLive').dataset.state = st; $('#gluCard').dataset.state = st;
    $('#liveState').textContent = LBL[st]; $('#gluPill').textContent = LBL[st];
    $('#gluMsg').textContent = MSG[st]; $('#gluSub').textContent = SUB[st];
    $('#gluBar').style.width = clamp((v - 20) / 380 * 100, 4, 100) + '%';
    const w = $('#waveP'); w.setAttribute('d', waveFor(v));
    if (anim && !REDUCED) { w.style.strokeDasharray = 900; w.style.strokeDashoffset = 900; w.getBoundingClientRect(); w.style.transition = 'stroke-dashoffset .9s ease'; w.style.strokeDashoffset = 0; }
    else { w.style.strokeDasharray = 'none'; }
    range.setAttribute('aria-valuetext', `${v} ملغ/دل، ${LBL[st]} (مثال توضيحي)`);
  }
  on(range, 'input', () => { S.glu = +range.value; renderGlucose(false); });
  on(range, 'change', () => renderGlucose(true));

  /* --- التبويبات --- */
  function showView(name) {
    $$('.app-view', app).forEach(v => v.hidden = v.id !== 'v-' + name);
    $$('.tab', app).forEach(t => { const o = t.dataset.view === name; t.classList.toggle('on', o); t.setAttribute('aria-current', o ? 'page' : 'false'); });
    if (name === 'report') renderReport();
    if (name === 'rescuer') renderRescuer();
  }
  $$('.tab', app).forEach(t => on(t, 'click', () => showView(t.dataset.view)));

  /* --- سجل القراءات --- */
  function renderLog() {
    const box = $('#recentLog');
    if (!S.readings.length) { box.innerHTML = '<p class="muted">ما توجد قراءات مسجلة. جرّب ＋ قراءة.</p>'; return; }
    box.innerHTML = S.readings.slice(0, 4).map(r => {
      const st = stateOf(r.v);
      return `<div class="log-row"><span class="a-ic"><svg class="ic"><use href="#i-drop"/></svg></span><div><b>${r.v} ملغ/دل</b><small>${LBL[st]} • قراءة تجريبية</small></div><span class="t">${fmtTime(r.t)}</span></div>`;
    }).join('');
  }
  on($('#addReading'), 'click', () => {
    S.readings.unshift({ v: S.glu, t: new Date() }); if (S.readings.length > 40) S.readings.pop();
    renderLog(); renderReport(); renderRescuer();
    const b = $('#addReading'); b.textContent = '✓ تم التسجيل'; setTimeout(() => b.textContent = '＋ قراءة', 1200);
  });

  /* --- الإنسولين --- */
  const form = $('#insForm'), units = $('#insUnits'), err = $('#insErr');
  function renderDoses() {
    const ul = $('#doseHist');
    if (!S.doses.length) { ul.innerHTML = '<li class="empty">لا توجد جرعات مسجلة بعد.</li>'; }
    else ul.innerHTML = S.doses.map(d => `<li><span class="a-ic green" style="width:38px;height:38px"><svg class="ic"><use href="#i-syringe"/></svg></span><b>${d.u} وحدة</b><span>${fmtDate(d.t)} • ${fmtTime(d.t)}</span></li>`).join('');
    const last = S.doses[0];
    $('#lastDose').textContent = last ? `${last.u} وحدة • ${fmtTime(last.t)}` : 'لا توجد جرعات بعد';
    $('#repDoses').innerHTML = S.doses.length ? S.doses.slice(0, 4).map(d => `<div class="log-row"><span class="a-ic green"><svg class="ic"><use href="#i-syringe"/></svg></span><div><b>${d.u} وحدة</b><small>${fmtDate(d.t)}</small></div><span class="t">${fmtTime(d.t)}</span></div>`).join('') : '<p class="muted">لا توجد جرعات مسجلة</p>';
    $('#repIns').textContent = S.doses.reduce((a, d) => a + d.u, 0);
    $('#rescIns').textContent = last ? `${last.u} وحدة — ${fmtDate(last.t)} ${fmtTime(last.t)}` : 'لا توجد جرعات';
  }
  on(form, 'submit', e => {
    e.preventDefault();
    const raw = String(units.value).replace(',', '.').trim(), u = parseFloat(raw);
    if (!raw) return showErr('اكتب رقماً تجريبياً أولاً.');
    if (!Number.isFinite(u) || u < .5 || u > 100) return showErr('اكتب رقماً بين 0.5 و 100 (للتجربة فقط).');
    err.hidden = true; units.removeAttribute('aria-invalid');
    S.doses.unshift({ u: Math.round(u * 2) / 2, t: new Date() }); if (S.doses.length > 30) S.doses.pop();
    units.value = ''; renderDoses();
    const ok = $('#insOk'); ok.hidden = false; ok.style.animation = 'none'; ok.offsetWidth; ok.style.animation = '';
    clearTimeout(ok._t); ok._t = setTimeout(() => ok.hidden = true, 2600);
    showView('patient');
    const c = $('.ins-card'); c.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04)', boxShadow: '0 0 0 4px rgba(18,144,95,.35)' }, { transform: 'scale(1)' }], { duration: 700 });
  });
  function showErr(m) { err.textContent = m; err.hidden = false; units.setAttribute('aria-invalid', 'true'); units.focus(); }
  on($('#addDoseJump'), 'click', () => { units.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'center' }); setTimeout(() => units.focus({ preventScroll: true }), 400); });

  /* --- التقرير --- */
  function renderReport() {
    const R = S.readings, n = R.length;
    const L = R.filter(r => r.v < 70).length, H = R.filter(r => r.v > 180).length, N = n - L - H;
    const pct = n ? Math.round(N / n * 100) : 0;
    $('#repDonut').style.setProperty('--p', pct); $('#repPct').textContent = pct + '%';
    $('#repN').textContent = N; $('#repH').textContent = H; $('#repL').textContent = L;
    $('#repCnt').textContent = n; $('#repAvg').textContent = n ? Math.round(R.reduce((a, r) => a + r.v, 0) / n) : '—';
    const sp = $('#repSpark'), pts = R.slice(0, 12).reverse();
    if (pts.length < 2) sp.innerHTML = '<rect x="0" y="22" width="200" height="22" rx="6" fill="#E3F6EC"/>' + (pts.length ? `<circle cx="100" cy="33" r="4" fill="#172F70"/>` : '');
    else {
      const xy = pts.map((r, i) => [10 + i * (180 / (pts.length - 1)), 56 - clamp((r.v - 20) / 380, 0, 1) * 52]);
      sp.innerHTML = '<rect x="0" y="' + (56 - 160 / 380 * 52) + '" width="200" height="' + (110 / 380 * 52) + '" fill="#E3F6EC"/><polyline fill="none" stroke="#172F70" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" points="' + xy.map(p => p.join(',')).join(' ') + '"/>' + xy.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="2.8" fill="#D71935"/>`).join('');
    }
  }
  function renderRescuer() {
    const r = S.readings[0];
    $('#rescGlu').textContent = r ? `${r.v} ملغ/دل — ${LBL[stateOf(r.v)]} — ${fmtDate(r.t)} ${fmtTime(r.t)}` : 'لا توجد قراءات مسجلة بعد';
  }

  /* --- الورقة السفلية --- */
  const sheet = $('#sheet'), sbg = $('#sheetBg');
  let lastFocus = null;
  function openSheet({ icon = 'i-hand', cls = '', title, body, list = [] }) {
    lastFocus = document.activeElement;
    $('#sheetIc').className = 'sheet-ic ' + cls; $('#sheetIc').innerHTML = `<svg class="ic"><use href="#${icon}"/></svg>`;
    $('#sheetTitle').textContent = title; $('#sheetBody').textContent = body;
    const ul = $('#sheetList'); ul.innerHTML = '';
    list.forEach(it => { const li = document.createElement('li'); li.innerHTML = it.html; ul.appendChild(li); if (it.after) setTimeout(() => it.after(li), it.delay); });
    sheet.hidden = sbg.hidden = false; $('#sheetClose').focus();
  }
  function closeSheet() { sheet.hidden = sbg.hidden = true; lastFocus && lastFocus.focus && lastFocus.focus({ preventScroll: true }); }
  on($('#sheetClose'), 'click', closeSheet); on(sbg, 'click', closeSheet);
  on(document, 'keydown', e => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
  const contacts = () => ['أخي (مثال)', 'أمي (مثال)'].map((n, i) => ({
    html: `<span class="a-ic" style="width:34px;height:34px"><svg class="ic"><use href="#i-user"/></svg></span><b>${n}</b><span class="st wait">جاري تجهيز الرسالة…</span>`,
    delay: 900 + i * 700,
    after: li => { const s = $('.st', li); s.classList.remove('wait'); s.innerHTML = '<svg class="ic" style="width:1em;height:1em"><use href="#i-check"/></svg> رسالة جاهزة (محاكاة)'; }
  }));

  /* --- شلونك اليوم --- */
  function checkin(kind) {
    const pill = $('#ciPill');
    if (kind === 'ok') {
      S.checkin = 'ok'; pill.className = 'pill'; pill.style.cssText = 'background:var(--green-soft);color:var(--green)'; pill.textContent = 'بخير • الآن';
      const t = $('#okToast'); t.hidden = false; t.style.animation = 'none'; t.offsetWidth; t.style.animation = '';
      clearTimeout(t._t); t._t = setTimeout(() => t.hidden = true, 2300);
    } else {
      S.checkin = 'help'; pill.className = 'pill amber'; pill.style.cssText = ''; pill.textContent = 'يحتاج مساعدة • الآن';
      openSheet({ icon: 'i-hand', title: 'تم تسجيل: أحتاج مساعدة', body: 'إذا كانت متابعة السلامة مفعّلة وجهات الاتصال مضافة بالتطبيق، يمكن تجهيز رسالة لإبلاغهم بحالتك.', list: contacts() });
    }
  }
  on($('#btnOk'), 'click', () => checkin('ok')); on($('#btnHelp'), 'click', () => checkin('help'));
  $$('[data-ci]').forEach(b => on(b, 'click', () => { showView('patient'); checkin(b.dataset.ci); }));

  on($('#sosBtn'), 'click', () => openSheet({ icon: 'i-bell', cls: 'red', title: 'طوارئ فورية (محاكاة)', body: 'بالتطبيق الحقيقي، ضغطة SOS تجهّز الاتصال وتبلّغ عائلتك برسالة جاهزة. هنا لا يتصل المحاكي بأي أحد.', list: contacts() }));
  on($('#notifyBtn'), 'click', () => openSheet({ icon: 'i-users', title: 'إبلاغ القريب (محاكاة)', body: 'يجهّز رسالة جاهزة لأقرب شخص أضفته بجهات الاتصال.', list: contacts().slice(0, 1) }));
  on($('#appMenuBtn'), 'click', () => openSheet({ icon: 'i-menu', title: 'قائمة التطبيق (محاكاة)', body: 'من القائمة بالتطبيق: تعديل معلومات المريض • المشاركة السحابية • متابعة السلامة • رقم الطوارئ • الوضع الليلي.' }));
  on($('#safetyCard'), 'click', () => {
    S.safety = !S.safety; const c = $('#safetyCard'); c.setAttribute('aria-pressed', S.safety);
    $('#safetyTxt').textContent = S.safety ? 'مفعّلة • تعمل بالنسخة التجريبية' : 'غير مفعّلة • اضغط للتفعيل';
    $('#safetyTxt2').textContent = S.safety ? 'الأهل: 2 (مثال) • الموقع: مفعّل • اتصال بعد 2 د' : 'الأهل: 0 • الموقع: مفعّل • اتصال بعد 2 د';
  });
  on($('#cardLink'), 'click', () => openCard());

  on($('#demoReset'), 'click', () => {
    S.glu = 112; range.value = 112; S.readings = []; S.doses = []; S.safety = false; S.checkin = null;
    const pill = $('#ciPill'); pill.className = 'pill amber'; pill.style.cssText = ''; pill.textContent = 'لم تسجّل اليوم';
    $('#safetyCard').setAttribute('aria-pressed', 'false'); $('#safetyTxt').textContent = 'غير مفعّلة • اضغط للتفعيل'; $('#safetyTxt2').textContent = 'الأهل: 0 • الموقع: مفعّل • اتصال بعد 2 د';
    renderGlucose(true); renderLog(); renderDoses(); renderReport(); renderRescuer(); showView('patient'); closeSheet();
  });

  renderGlucose(false); renderLog(); renderDoses(); renderReport(); renderRescuer();
})();

/* =========================================================
   البطاقة الطبية (نافذة)
   ========================================================= */
const cardModal = $('#cardModal');
function openCard() { if (cardModal && !cardModal.open) { cardModal.showModal(); } }
on($('#openCard'), 'click', openCard);
on($('#mcPreview'), 'click', openCard);
on($('#cmClose'), 'click', () => cardModal.close());
on(cardModal, 'click', e => { if (e.target === cardModal) cardModal.close(); });

/* =========================================================
   السيناريو السينمائي
   ========================================================= */
(function scenario() {
  const th = $('#theater'); if (!th) return;
  /* رسم الغرفة */
  const room = unwell => `
  <svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${unwell ? 'غرفة المعيشة: محمد يحس بتعب وهاتفه يعرض فحص شلونك اليوم' : 'غرفة المعيشة ليلاً ومحمد جالس وحده'}">
    <defs>
      <linearGradient id="w${+unwell}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#18286A"/><stop offset="1" stop-color="#0B1440"/></linearGradient>
      <radialGradient id="l${+unwell}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFD48A" stop-opacity=".85"/><stop offset=".55" stop-color="#FFB45C" stop-opacity=".18"/><stop offset="1" stop-color="#FFB45C" stop-opacity="0"/></radialGradient>
      <radialGradient id="p${+unwell}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${unwell ? '#FFB347' : '#9CC0FF'}" stop-opacity=".9"/><stop offset="1" stop-color="${unwell ? '#FFB347' : '#9CC0FF'}" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="800" height="450" fill="url(#w${+unwell})"/>
    <g><rect x="110" y="60" width="180" height="190" rx="10" fill="#0A1235" stroke="#2D429A" stroke-width="5"/>
       <line x1="200" y1="60" x2="200" y2="250" stroke="#2D429A" stroke-width="4"/><line x1="110" y1="155" x2="290" y2="155" stroke="#2D429A" stroke-width="4"/>
       <circle cx="245" cy="102" r="20" fill="#FDF1DC"/><circle cx="254" cy="96" r="18" fill="#0A1235"/>
       <g fill="#fff" opacity=".8"><circle cx="140" cy="90" r="1.8"/><circle cx="165" cy="125" r="1.4"/><circle cx="150" cy="190" r="1.6"/><circle cx="262" cy="200" r="1.5"/><circle cx="225" cy="140" r="1.2"/></g></g>
    <rect y="330" width="800" height="120" fill="#09102E"/>
    <ellipse cx="560" cy="205" rx="300" ry="230" fill="url(#l${+unwell})" class="flick"/>
    <g><rect x="250" y="215" width="320" height="120" rx="38" fill="#2B3F82"/><rect x="238" y="168" width="344" height="96" rx="40" fill="#34499A"/><rect x="228" y="228" width="40" height="110" rx="20" fill="#3A50A6"/><rect x="552" y="228" width="40" height="110" rx="20" fill="#3A50A6"/></g>
    <g transform="${unwell ? 'rotate(12 410 300) translate(10 8)' : ''}">
       <path d="M365 300 q0-70 45-78 q45 8 45 78z" fill="#8FA4E0"/>
       <circle cx="410" cy="190" r="26" fill="#C9A98E"/><path d="M386 184 q24-26 48 0 q-4-18-24-20 q-20 2-24 20z" fill="#2A2018"/>
       ${unwell ? '<path d="M398 197 q12 6 24 0" stroke="#7A5A44" stroke-width="3" fill="none" stroke-linecap="round"/>' : '<path d="M398 196 q12 8 24 0" stroke="#7A5A44" stroke-width="3" fill="none" stroke-linecap="round"/>'}
    </g>
    <g><rect x="600" y="300" width="110" height="12" rx="4" fill="#24376F"/><rect x="612" y="312" width="8" height="40" fill="#1B2B5E"/><rect x="690" y="312" width="8" height="40" fill="#1B2B5E"/>
       <rect x="630" y="272" width="30" height="28" rx="4" fill="#12204F" stroke="${unwell ? '#FFB347' : '#7C9BE8'}" stroke-width="2"/>
       <circle cx="645" cy="286" r="46" fill="url(#p${+unwell})" class="pglow"/>
       <rect x="672" y="250" width="6" height="52" fill="#3B4F94"/><path d="M652 250 l44 0 -8 -34 -28 0z" fill="#FFD48A"/></g>
    ${unwell ? '<g class="waves" fill="none" stroke="#FFB347" stroke-width="2"><circle cx="645" cy="286" r="30" opacity=".6"><animate attributeName="r" values="26;70" dur="2.2s" repeatCount="indefinite"/><animate attributeName="opacity" values=".6;0" dur="2.2s" repeatCount="indefinite"/></circle><circle cx="645" cy="286" r="30" opacity=".6"><animate attributeName="r" values="26;70" dur="2.2s" begin="1.1s" repeatCount="indefinite"/><animate attributeName="opacity" values=".6;0" dur="2.2s" begin="1.1s" repeatCount="indefinite"/></circle></g>' : ''}
  </svg>`;
  $('#art0').innerHTML = room(false); $('#art1').innerHTML = room(true);

  const scenes = $$('.scene', th), N = scenes.length, DUR = [5200, 5800, 6600, 5600, 6600, 8000];
  const dots = $('#thDots'), playBtn = $('#thPlay'), playUse = $('use', playBtn);
  let idx = 0, playing = false, timer = null, inView = true;
  const dotEls = scenes.map((_, i) => {
    const d = document.createElement('button'); d.type = 'button'; d.className = 'dot'; d.setAttribute('aria-label', 'المشهد ' + (i + 1));
    on(d, 'click', () => { th.classList.add('started'); go(i); }); dots.appendChild(d); return d;
  });
  function go(i, kick = true) {
    idx = clamp(i, 0, N - 1);
    scenes.forEach((s, k) => s.classList.toggle('on', k === idx));
    dotEls.forEach((d, k) => { d.classList.toggle('on', k === idx); d.classList.toggle('done', k < idx); });
    th.dataset.scene = idx;
    if (kick) Music.kick(.75);
    clearTimeout(timer);
    if (playing && inView) timer = setTimeout(() => { if (idx < N - 1) go(idx + 1); else setPlaying(false); }, DUR[idx]);
  }
  function setPlaying(p) {
    playing = p; th.dataset.playing = p; playUse.setAttribute('href', p ? '#i-pause' : '#i-play');
    clearTimeout(timer);
    if (p && inView) timer = setTimeout(() => { if (idx < N - 1) go(idx + 1); else setPlaying(false); }, DUR[idx]);
  }
  on($('#stageStart'), 'click', () => { th.classList.add('started'); go(0); setPlaying(!REDUCED); });
  on(playBtn, 'click', () => { th.classList.add('started'); if (!playing && idx === N - 1) go(0); setPlaying(!playing); });
  on($('#thNext'), 'click', () => { th.classList.add('started'); go(idx + 1); });
  on($('#thPrev'), 'click', () => { th.classList.add('started'); go(idx - 1); });
  new IntersectionObserver(e => { inView = e[0].isIntersecting; if (!inView) clearTimeout(timer); else if (playing) go(idx, false); }, { threshold: .3 }).observe(th);
  go(0, false);
  Particles($('#stageCanvas'), { count: 48, color: '255,212,138', warm: true });
})();

/* =========================================================
   خطوات الاستخدام
   ========================================================= */
(function how() {
  const art = $('#howArt'); if (!art) return;
  const C = { n: '#172F70', r: '#D71935', s: '#EDF1FA', g: '#12905F', a: '#B8730A' };
  const field = (y, w = 220, c = C.s) => `<rect x="50" y="${y}" width="${w}" height="26" rx="13" fill="${c}"/>`;
  const frame = inner => `<svg viewBox="0 0 320 240" role="img">${inner}</svg>`;
  const ART = [
    () => frame(`<rect x="30" y="14" width="260" height="212" rx="26" fill="#fff" stroke="#DCE3F2"/><circle cx="62" cy="44" r="14" fill="${C.s}"/><rect x="86" y="36" width="110" height="10" rx="5" fill="${C.n}"/>${field(70)}${field(104, 130)}${field(138, 90)}<rect x="50" y="176" width="220" height="30" rx="15" fill="${C.n}"/><path class="anim" d="M150 191l8 7 14-14" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>`),
    () => frame(`<rect x="30" y="14" width="260" height="212" rx="26" fill="${C.n}"/><path d="M62 70c10 13 17 22 17 30a17 17 0 0 1-34 0c0-8 7-17 17-30z" fill="${C.r}"/><text x="170" y="112" font-size="54" fill="#fff" font-weight="700" text-anchor="middle">112</text><text x="170" y="136" font-size="13" fill="#C5D1F5" text-anchor="middle">ملغ/دل • قراءة توضيحية</text><rect x="52" y="168" width="216" height="12" rx="6" fill="#ffffff22"/><rect class="anim" x="52" y="168" width="120" height="12" rx="6" fill="#34C98B"/>`),
    () => frame(`<rect x="30" y="14" width="260" height="212" rx="26" fill="#fff" stroke="#DCE3F2"/><g transform="translate(60 40) rotate(0)"><rect x="0" y="22" width="120" height="22" rx="6" fill="${C.g}"/><rect x="120" y="29" width="26" height="8" fill="#9AA6C6"/><rect x="146" y="26" width="6" height="14" rx="2" fill="#9AA6C6"/><rect x="18" y="10" width="8" height="12" fill="#9AA6C6"/></g><rect x="52" y="108" width="216" height="34" rx="14" fill="${C.s}"/><text x="64" y="130" font-size="14" fill="${C.n}" font-weight="700">رقم تجريبي • الوقت</text><rect x="52" y="152" width="216" height="34" rx="14" fill="${C.s}"/><text x="64" y="174" font-size="14" fill="${C.n}" font-weight="700">سجل الجرعات</text>`),
    () => frame(`<rect x="30" y="14" width="260" height="212" rx="26" fill="#fff" stroke="#DCE3F2"/><circle cx="160" cy="70" r="26" fill="${C.n}"/><path d="M148 70l9 9 15-17" stroke="#fff" stroke-width="3.4" fill="none" stroke-linecap="round"/><g><line x1="160" y1="96" x2="90" y2="150" stroke="#B8C6EE" stroke-width="3" stroke-dasharray="6 6"/><line x1="160" y1="96" x2="230" y2="150" stroke="#B8C6EE" stroke-width="3" stroke-dasharray="6 6"/></g><circle cx="90" cy="165" r="22" fill="${C.s}"/><circle cx="230" cy="165" r="22" fill="${C.s}"/><circle cx="90" cy="160" r="8" fill="${C.r}"/><circle cx="230" cy="160" r="8" fill="${C.r}"/><rect x="74" y="168" width="32" height="12" rx="6" fill="${C.r}"/><rect x="214" y="168" width="32" height="12" rx="6" fill="${C.r}"/>`),
    () => frame(`<rect x="30" y="14" width="260" height="212" rx="26" fill="#fff" stroke="#DCE3F2"/><text x="160" y="62" font-size="22" font-weight="700" fill="${C.n}" text-anchor="middle">شلونك اليوم؟</text><rect x="52" y="86" width="104" height="46" rx="23" fill="#E3F6EC"/><text x="104" y="115" font-size="15" font-weight="700" fill="${C.g}" text-anchor="middle">أنا بخير</text><rect x="164" y="86" width="104" height="46" rx="23" fill="#FDF1DC"/><text x="216" y="115" font-size="15" font-weight="700" fill="${C.a}" text-anchor="middle">أحتاج مساعدة</text><circle class="anim" cx="104" cy="170" r="20" fill="#E3F6EC"/><path d="M95 170l7 7 12-14" stroke="${C.g}" stroke-width="3" fill="none" stroke-linecap="round"/><text x="200" y="176" font-size="13" fill="#5E6A8A" text-anchor="middle">يومياً بلمسة</text>`),
    () => frame(`<g transform="rotate(-5 160 120)"><rect x="40" y="40" width="240" height="150" rx="20" fill="#fff" stroke="#DCE3F2"/><rect x="40" y="40" width="240" height="38" rx="20" fill="${C.n}"/><rect x="40" y="60" width="240" height="18" fill="${C.n}"/><circle cx="68" cy="59" r="9" fill="${C.r}"/><rect x="86" y="53" width="90" height="12" rx="6" fill="#fff" opacity=".85"/><rect x="58" y="96" width="110" height="10" rx="5" fill="#C9D3EC"/><rect x="58" y="116" width="90" height="10" rx="5" fill="#E0E6F5"/><rect x="58" y="136" width="100" height="10" rx="5" fill="#E0E6F5"/><g fill="${C.n}"><rect x="196" y="92" width="62" height="62" rx="6" opacity=".1"/><rect x="202" y="98" width="18" height="18"/><rect x="234" y="98" width="18" height="18"/><rect x="202" y="130" width="18" height="18"/><rect x="228" y="124" width="8" height="8"/><rect x="242" y="136" width="10" height="10"/></g></g>`)
  ];
  const btns = $$('.hs'); let cur = 0;
  function set(i) {
    cur = (i + 6) % 6;
    btns.forEach((b, k) => { b.classList.toggle('on', k === cur); b.classList.toggle('done', k < cur); b.setAttribute('aria-current', k === cur ? 'step' : 'false'); });
    $('#howBar').style.width = ((cur + 1) / 6 * 100) + '%'; $('#howCount').textContent = `${cur + 1} / 6`;
    art.innerHTML = ART[cur]();
  }
  btns.forEach((b, k) => on(b, 'click', () => set(k)));
  on($('#howNext'), 'click', () => set(cur + 1)); on($('#howPrev'), 'click', () => set(cur - 1));
  set(0);
})();

/* =========================================================
   المعرض + العرض بملء الشاشة
   ========================================================= */
(function gallery() {
  const track = $('#galTrack'); if (!track) return;
  const items = [
    { f: 'dashboard', t: 'الواجهة الرئيسية', s: 'قراءة السكر، شلونك اليوم؟، SOS', w: 720, h: 2562 },
    { f: 'profile', t: 'الملف الطبي للمريض', s: 'بيانات المريض وجهات الاتصال', w: 553, h: 2576 },
    { f: 'medical-card', t: 'بطاقة المسعف الطبية', s: 'معلومات الطوارئ بعد مسح QR', w: 720, h: 6145 },
    { f: 'report', t: 'التقرير الصحي', s: 'القراءات والمتوسط والتوزيع', w: 533, h: 2576 },
    { f: 'cloud', t: 'المشاركة السحابية', s: 'اختيارية وقابلة للإيقاف', w: 720, h: 1544 },
    { f: 'menu', t: 'القائمة وإعدادات السلامة', s: 'السلامة والطوارئ والوضع الليلي', w: 720, h: 1544 },
    { f: 'welcome', t: 'شاشة الترحيب', s: 'الشعار الأصلي لـ Dia SOS', w: 1201 / 1201 * 720, h: 1544 }
  ];
  items.forEach((it, i) => {
    const fig = document.createElement('figure'); fig.className = 'gal-item'; fig.dataset.i = i;
    fig.innerHTML = `<div class="phone"><div class="phone-screen scrollable" tabindex="0" aria-label="${it.t} — قابلة للتمرير"><img src="assets/${it.f}.webp" alt="لقطة من التطبيق: ${it.t}" width="${it.w}" height="${it.h}" loading="lazy" decoding="async"></div><button type="button" class="zoom-btn" aria-label="عرض ${it.t} بملء الشاشة"><svg class="ic"><use href="#i-expand"/></svg></button></div><figcaption>${it.t}<small>${it.s}</small></figcaption>`;
    track.appendChild(fig);
    on($('img', fig), 'click', () => openLb(i)); on($('.zoom-btn', fig), 'click', () => openLb(i));
  });
  const dots = $('#galDots'), figs = $$('.gal-item', track);
  const dotEls = items.map((_, i) => { const d = document.createElement('button'); d.type = 'button'; d.className = 'dot'; d.setAttribute('aria-label', 'اللقطة ' + (i + 1)); on(d, 'click', () => goTo(i)); dots.appendChild(d); return d; });
  let cur = 0;
  function goTo(i) { cur = clamp(i, 0, items.length - 1); figs[cur].scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', inline: 'center', block: 'nearest' }); mark(cur); }
  function mark(i) { dotEls.forEach((d, k) => d.classList.toggle('on', k === i)); }
  const galIO = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { cur = +e.target.dataset.i; mark(cur); } }), { root: track, threshold: .7 });
  figs.forEach(f => galIO.observe(f));
  on($('#galNext'), 'click', () => goTo(cur + 1)); on($('#galPrev'), 'click', () => goTo(cur - 1));
  on(track, 'keydown', e => { if (e.target !== track) return; if (e.key === 'ArrowLeft') { goTo(cur + 1); e.preventDefault(); } if (e.key === 'ArrowRight') { goTo(cur - 1); e.preventDefault(); } });
  mark(0);

  const lb = $('#lightbox'); let li = 0;
  function openLb(i) { li = i; paint(); if (!lb.open) lb.showModal(); }
  function paint() {
    const it = items[li]; $('#lbTitle').textContent = `${it.t} (${li + 1}/${items.length})`;
    const im = $('#lbImg'); im.src = `assets/${it.f}.webp`; im.alt = `لقطة من التطبيق: ${it.t}`; $('#lbBox').scrollTop = 0;
  }
  const step = d => { li = (li + d + items.length) % items.length; paint(); };
  on($('#lbNext'), 'click', () => step(1)); on($('#lbPrev'), 'click', () => step(-1)); on($('#lbClose'), 'click', () => lb.close());
  on(lb, 'keydown', e => { if (e.key === 'ArrowLeft') step(1); if (e.key === 'ArrowRight') step(-1); });
  on(lb, 'click', e => { if (e.target === lb) lb.close(); });
})();

/* =========================================================
   الرسم البياني والتقرير (بيانات تجريبية)
   ========================================================= */
(function reports() {
  const box = $('#chart'); if (!box) return;
  const DATA = [118, 95, 142, 176, 88, 131, 205, 110, 92, 150, 168, 74, 124, 139];
  const INS = { 7: 42, 14: 86 };
  const st = v => v < 70 ? 'low' : v > 180 ? 'high' : 'normal';
  const COL = { low: '#D71935', normal: '#12905F', high: '#D98A0B' };
  const tip = $('#chartTip'); let range = 7;
  function draw() {
    const d = DATA.slice(-range), W = 640, H = 340, m = { l: 44, r: 20, t: 20, b: 40 };
    const x = i => m.l + i * ((W - m.l - m.r) / (d.length - 1)), y = v => m.t + (1 - clamp((v - 40) / 200, 0, 1)) * (H - m.t - m.b);
    let path = `M${x(0)} ${y(d[0])}`;
    for (let i = 1; i < d.length; i++) { const cx = (x(i - 1) + x(i)) / 2; path += ` C${cx} ${y(d[i - 1])} ${cx} ${y(d[i])} ${x(i)} ${y(d[i])}`; }
    const grid = [40, 70, 120, 180, 240].map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="#E3E9F7"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="#5E6A8A">${v}</text>`).join('');
    const pts = d.map((v, i) => `<circle class="pt" tabindex="0" role="img" aria-label="القراءة ${v} ملغ/دل" cx="${x(i)}" cy="${y(v)}" r="5.5" fill="#fff" stroke="${COL[st(v)]}" stroke-width="3" data-v="${v}" data-i="${i}"/>`).join('');
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="false" style="direction:ltr"><defs><linearGradient id="ar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#172F70" stop-opacity=".22"/><stop offset="1" stop-color="#172F70" stop-opacity="0"/></linearGradient></defs>
      <rect x="${m.l}" y="${y(180)}" width="${W - m.l - m.r}" height="${y(70) - y(180)}" fill="#E3F6EC" opacity=".8" rx="8"/>${grid}
      <path d="${path} L${x(d.length - 1)} ${H - m.b} L${x(0)} ${H - m.b}Z" fill="url(#ar)"/>
      <path class="line" id="chartLine" d="${path}" fill="none" stroke="#172F70" stroke-width="3.5" stroke-linecap="round"/>${pts}
      <text x="${m.l}" y="${H - 10}" font-size="12" fill="#5E6A8A">قبل ${range} أيام</text><text x="${W - m.r}" y="${H - 10}" font-size="12" fill="#5E6A8A" text-anchor="end">اليوم</text></svg>`;
    box.appendChild(tip); tip.hidden = true;
    const ln = $('#chartLine', box); const len = ln.getTotalLength ? ln.getTotalLength() : 1200; box.style.setProperty('--len', len);
    if (REDUCED) ln.style.strokeDashoffset = 0;
    box.classList.remove('in'); void box.offsetWidth; box.classList.add('in');
    const show = el => {
      const bb = el.getBoundingClientRect(), pb = box.getBoundingClientRect(); const v = +el.dataset.v;
      tip.textContent = `${v} ملغ/دل • ${{ low: 'منخفض', normal: 'طبيعي', high: 'مرتفع' }[st(v)]} (مثال)`;
      tip.style.left = (bb.left + bb.width / 2 - pb.left) + 'px'; tip.style.top = (bb.top - pb.top) + 'px'; tip.hidden = false;
    };
    $$('.pt', box).forEach(p => { on(p, 'pointerenter', () => show(p)); on(p, 'focus', () => show(p)); on(p, 'click', () => show(p)); on(p, 'pointerleave', () => tip.hidden = true); on(p, 'blur', () => tip.hidden = true); });
    // إحصاءات + توزيع
    const L = d.filter(v => v < 70).length, H2 = d.filter(v => v > 180).length, Nn = d.length - L - H2;
    $('#sCount').textContent = d.length; $('#sAvg').textContent = Math.round(d.reduce((a, b) => a + b, 0) / d.length); $('#sIns').textContent = INS[range];
    const pc = n => (n / d.length * 100).toFixed(1) + '%';
    $('#dist').innerHTML = `<i style="width:${pc(L)};background:#D71935"></i><i style="width:${pc(Nn)};background:#12905F"></i><i style="width:${pc(H2)};background:#D98A0B"></i>`;
    let lg = $('.dist-legend'); if (!lg) { lg = document.createElement('div'); lg.className = 'dist-legend'; $('#dist').after(lg); }
    lg.innerHTML = `<span><i style="background:#D71935"></i>منخفض: ${L}</span><span><i style="background:#12905F"></i>ضمن 70–180: ${Nn}</span><span><i style="background:#D98A0B"></i>مرتفع: ${H2}</span>`;
    // معاينة التقرير
    const last = d.slice(-3).reverse().map((v, i) => `- ${v} ملغ/دل (مثال ${i + 1})`).join('\n');
    $('#repText').textContent = `Dia SOS — تقرير تجريبي\n--- بيانات المريض ---\nالاسم: محمد (مثال)\nفصيلة الدم: O+\nنوع السكري: النوع الأول\n--- ملخص ${range} أيام (بيانات تجريبية) ---\nعدد القراءات: ${d.length}\nالمتوسط: ${Math.round(d.reduce((a, b) => a + b, 0) / d.length)} ملغ/دل\nمنخفض: ${L} • ضمن النطاق: ${Nn} • مرتفع: ${H2}\n--- آخر القراءات ---\n${last}\n--- جرعات الإنسولين ---\nمجموع تجريبي: ${INS[range]} وحدة\nإخلاء مسؤولية: هذا النظام يوثّق المعلومات فقط، ولا يشخّص ولا يوصي بعلاج طبي.`;
  }
  $$('.seg button').forEach(b => on(b, 'click', () => { $$('.seg button').forEach(x => x.classList.toggle('on', x === b)); range = +b.dataset.range; draw(); }));
  let drawn = false;
  new IntersectionObserver(e => { if (e[0].isIntersecting && !drawn) { drawn = true; draw(); } }, { threshold: .25 }).observe(box);
  draw();
  on($('#copyRep'), 'click', async () => {
    const b = $('#copyRep'), t = $('#repText').textContent; let ok = true;
    try { await navigator.clipboard.writeText(t); } catch { try { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } catch { ok = false; } }
    const old = b.innerHTML; b.textContent = ok ? '✓ تم النسخ' : 'تعذّر النسخ'; setTimeout(() => b.innerHTML = old, 1600);
  });
})();

/* ---------- تشغيل حلقة الرسم ---------- */
requestAnimationFrame(tick);

/* ---------- معالجة أخطاء عامة (لا تكسر الموقع) ---------- */
window.addEventListener('error', e => { console.warn('[Dia SOS]', e.message); });
})();
