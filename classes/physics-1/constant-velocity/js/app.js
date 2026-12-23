// Constant Velocity Carts — tools, input, stopwatch, prediction and playback.
(function () {
  'use strict';
  const CV = window.CV;
  const STORE = 'cv-carts-v3';
  const $ = (s) => document.querySelector(s);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const snap = (v, step) => Math.round(v / step) * step;
  const round2 = (v) => Math.round(v * 100) / 100;
  const f2 = (v) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
  const f1 = (v) => (Math.abs(v) < 0.05 ? 0 : v).toFixed(1);
  const signed = (v) => (v < 0 ? `−${f2(-v)}` : f2(v));
  const paren = (v) => (v < 0 ? `(−${f2(-v)})` : f2(v)); // a value written after a minus sign
  const SAME_T = 0.005; // arrival times this close count as "the same moment"
  const C30 = Math.cos(Math.PI / 6);

  const PRESETS = [
    {
      name: 'Crossroads',
      tracks: [{ x: 0, y: 4, angle: 0, length: 10 }, { x: 5, y: 0, angle: 90, length: 8 }],
      carts: [{ tk: 0, s0: 1, v: 1 }, { tk: 1, s0: 2, v: 0.5 }],
    },
    {
      name: 'Near miss',
      tracks: [{ x: 0, y: 4, angle: 0, length: 10 }, { x: 5, y: 0, angle: 90, length: 8 }],
      carts: [{ tk: 0, s0: 1, v: 1 }, { tk: 1, s0: 2, v: 0.4 }],
    },
    {
      name: 'Head-on crash',
      tracks: [{ x: 0, y: 3, angle: 0, length: 10 }],
      carts: [{ tk: 0, s0: 1, v: 1 }, { tk: 0, s0: 9, v: -1 }],
    },
    {
      name: 'Catching up',
      tracks: [{ x: 0, y: 0, angle: 25, length: 10 }],
      carts: [{ tk: 0, s0: 1, v: 1.5 }, { tk: 0, s0: 4, v: 0.5 }],
    },
    {
      name: 'V-shaped crossing',
      tracks: [{ x: 5 - 6 * C30, y: 1, angle: 30, length: 10 }, { x: 5 + 6 * C30, y: 1, angle: 150, length: 10 }],
      carts: [{ tk: 0, s0: 2, v: 1 }, { tk: 1, s0: 3, v: 0.75 }],
    },
    {
      name: 'Measure speed with photogates',
      tracks: [{ x: 0, y: 3, angle: 0, length: 10 }],
      carts: [{ tk: 0, s0: 0.5, v: 1.25 }],
      gates: [{ tk: 0, s: 2 }, { tk: 0, s: 7 }],
      tools: { stopwatch: true },
    },
    { name: 'Empty bench', tracks: [{ x: 0, y: 3, angle: 0, length: 10 }], carts: [] },
  ];

  const HINTS = {
    move: 'Drag carts, arrow dots and tracks. Click anything to edit it. Drag the bench to look around.',
    track: 'Click and drag on the bench to draw a track.',
    cart: 'Click a track to put a cart on it.',
    gate: 'Click a track to add a photogate.',
    delete: 'Click a cart, track or photogate to remove it.',
  };

  let scene = CV.newScene();
  let sim = null;
  const pred = { a: null, b: null, meets: true, tp: '', px: null, py: null, locked: false, showMath: false };
  const st = {
    t: 0, playing: false, speed: 1, tool: 'move', selected: null, editable: true, prediction: pred,
    view: { cx: 5, cy: 3, k: 60 }, picking: false, hoverWorld: null, preview: null,
    strobe: false, meter: { on: false, x1: 0, y1: 1, x2: 2, y2: 1 }, graph: 'x', hover: null, gateTimes: new Map(),
  };
  const sw = { running: false, elapsed: 0, laps: [] };
  const panels = { stopwatch: false, graph: false, predict: false };

  const canvas = $('#world'), ctx = canvas.getContext('2d');
  const graphCanvas = $('#graphCanvas'), gctx = graphCanvas.getContext('2d');
  let dpr = 1, W = 0, H = 0, GW = 0, GH = 0;

  const trackById = (id) => CV.trackById(scene, id);
  const cartById = (id) => scene.carts.find((c) => c.id === id);
  const gateById = (id) => scene.gates.find((g) => g.id === id);

  // ---------- scene ----------
  function loadPreset(p) {
    scene = CV.newScene();
    const tracks = p.tracks.map((t) => CV.addTrack(scene, t));
    for (const c of p.carts) CV.addCart(scene, { trackId: tracks[c.tk].id, s0: c.s0, v: c.v });
    for (const g of p.gates || []) scene.gates.push({ id: scene.nextId++, trackId: tracks[g.tk].id, s: g.s });
    pred.px = pred.py = null; pred.tp = '';
    resetPrediction();
    st.selected = null;
    resetStopwatch();
    if (p.tools && p.tools.stopwatch) setPanel('stopwatch', true);
    changed();
    fit();
    placeMeter();
  }

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ scene, meter: st.meter, strobe: st.strobe }));
    } catch (_) { /* storage unavailable */ }
  }
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(STORE));
      if (!d || !d.scene || !Array.isArray(d.scene.tracks)) return false;
      scene = Object.assign(CV.newScene(), d.scene);
      if (!Array.isArray(scene.gates)) scene.gates = [];
      if (d.meter) st.meter = { ...d.meter };
      st.strobe = !!d.strobe;
      return true;
    } catch (_) { return false; }
  }

  function computeGateTimes() {
    st.gateTimes = new Map(scene.gates.map((g) => [g.id, CV.gateTimes(scene, sim, g)]));
  }

  // Call after any change to tracks or carts.
  function changed() {
    scene.gates = scene.gates.filter((g) => trackById(g.trackId));
    sim = CV.simulate(scene);
    computeGateTimes();
    setTime(0);
    setPlaying(false);
    const problems = CV.validate(scene);
    $('#warn').classList.toggle('hidden', !problems.length);
    $('#warn').textContent = problems.length ? '⚠️ ' + problems[0] : '';
    renderInspector();
    if (panels.predict) renderPredict();
    syncTools();
    save();
  }

  function setTime(t) {
    st.t = clamp(t, 0, sim ? sim.tEnd : 0);
    $('#clock').textContent = st.t.toFixed(2);
    const sc = $('#scrub');
    sc.max = Math.max(0.01, sim ? sim.tEnd : 0.01);
    sc.value = st.t;
  }

  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.add('hidden'), 2200);
  }

  // ---------- tools ----------
  function setTool(tool) {
    if (!st.editable && (tool === 'track' || tool === 'cart' || tool === 'delete')) { toast('Unlock your prediction to change the setup.'); return; }
    st.tool = tool;
    st.preview = null;
    syncTools();
  }
  function syncTools() {
    document.querySelectorAll('.tool').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === st.tool);
      b.disabled = !st.editable && ['track', 'cart', 'delete'].includes(b.dataset.tool);
    });
    document.querySelectorAll('.toggle').forEach((b) => {
      const k = b.dataset.toggle;
      b.classList.toggle('on', k === 'meter' ? st.meter.on : k === 'strobe' ? st.strobe : panels[k]);
    });
    $('#hint').textContent = !st.editable ? '🔒 Setup locked. Press ▶ to test your prediction!' : st.picking ? '📍 Click where you think they will crash.' : HINTS[st.tool];
    $('#lockBadge').classList.toggle('hidden', st.editable);
    canvas.style.cursor = st.picking ? 'crosshair' : st.tool === 'move' ? 'grab' : st.tool === 'delete' ? 'not-allowed' : 'crosshair';
  }
  document.querySelectorAll('.tool').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));

  function setPanel(name, on) {
    panels[name] = on;
    if (name === 'stopwatch') $('#stopwatch').classList.toggle('hidden', !on);
    if (name === 'graph') { $('#graphCard').classList.toggle('hidden', !on); if (on) resizeGraph(); }
    if (name === 'predict') {
      $('#predictCard').classList.toggle('hidden', !on);
      if (on) { st.selected = null; renderInspector(); $('#settings').classList.add('hidden'); renderPredict(); }
      else if (st.picking) { st.picking = false; }
    }
    syncTools();
  }
  function toggle(name) {
    if (name === 'meter') { st.meter.on = !st.meter.on; if (st.meter.on) placeMeter(true); save(); syncTools(); return; }
    if (name === 'strobe') { st.strobe = !st.strobe; save(); syncTools(); return; }
    setPanel(name, !panels[name]);
  }
  document.querySelectorAll('.toggle').forEach((b) => (b.onclick = () => toggle(b.dataset.toggle)));
  document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => {
    if (b.dataset.close === 'help') $('#help').classList.add('hidden');
    else setPanel(b.dataset.close, false);
  }));

  // Put the meter stick somewhere visible, below the first track.
  function placeMeter(onlyIfOffscreen) {
    const cam = CV.camera(st.view, W, H);
    const a = cam.toPx(st.meter.x1, st.meter.y1), b = cam.toPx(st.meter.x2, st.meter.y2);
    const visible = [a, b].every((p) => p.x > 90 && p.x < W - 20 && p.y > 20 && p.y < H - 100);
    if (onlyIfOffscreen && visible) return;
    const tr = scene.tracks[0];
    const c = cam.toWorld(W / 2, H * 0.7);
    const x = tr ? tr.x : c.x - 1, y = tr ? Math.min(tr.y, CV.trackEnd(tr).y) - 1.2 : c.y;
    st.meter.x1 = round2(x); st.meter.y1 = round2(y); st.meter.x2 = round2(x + 2); st.meter.y2 = round2(y);
  }

  // ---------- inspector ----------
  function el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v;
      else if (k === 'style') e.setAttribute('style', v);
      else if (k.startsWith('on')) e[k] = v;
      else e[k] = v;
    }
    for (const c of kids) if (c != null) e.append(c);
    return e;
  }

  function sliderRow(value, min, max, step, unit, onInput, disabled) {
    const range = el('input', { type: 'range', min, max, step, value, disabled });
    const num = el('input', { type: 'number', min, max, step, value: +(+value).toFixed(2), disabled });
    range.oninput = () => { num.value = range.value; onInput(+range.value, false); };
    range.onchange = () => onInput(+range.value, true);
    num.onchange = () => {
      let v = parseFloat(num.value);
      if (isNaN(v)) v = value;
      v = clamp(v, min, max);
      num.value = v; range.value = v;
      onInput(v, true);
    };
    return el('div', { class: 'slider-row' }, range, num, el('span', { class: 'unit', textContent: unit }));
  }

  let inspectorKey = '';
  function renderInspector() {
    const box = $('#inspector');
    const sel = st.selected;
    box.innerHTML = '';
    inspectorKey = '';
    if (!sel || sel.type === 'meter' || panels.predict) { box.classList.add('hidden'); return; }
    const locked = !st.editable;
    box.classList.remove('hidden');
    $('#settings').classList.add('hidden');

    if (sel.type === 'cart') {
      const c = cartById(sel.id);
      if (!c) { box.classList.add('hidden'); return; }
      const tr = trackById(c.trackId);
      box.append(
        el('h3', {}, el('span', { class: 'dot', style: `--c:${c.color}` }), `Cart ${c.name}`),
        el('label', { class: 'field', textContent: 'Velocity' }),
        sliderRow(c.v, -3, 3, 0.1, 'm/s', (v, done) => { c.v = round2(v); live(done); }, locked),
        el('label', { class: 'field', textContent: `Starts at (on track ${tr.name})` }),
        sliderRow(c.s0, 0, tr.length, 0.1, 'm', (v, done) => { c.s0 = round2(clamp(v, scene.cartSize / 2, tr.length - scene.cartSize / 2)); live(done); }, locked),
        el('label', { class: 'field', textContent: 'Color' }));
      const sw_ = el('div', { class: 'swatches' });
      for (const col of CV.COLORS) {
        const b = el('button', { class: 'swatch' + (c.color === col ? ' sel' : ''), title: col, style: `--c:${col}` });
        b.onclick = () => { c.color = col; save(); renderInspector(); };
        sw_.append(b);
      }
      box.append(sw_);
      box.append(el('div', { class: 'inspect-actions' },
        el('button', { class: 'danger', textContent: 'Remove cart', disabled: locked, onclick: () => removeSel() }),
        el('button', { textContent: 'Done', onclick: () => { st.selected = null; renderInspector(); } })));
    } else if (sel.type === 'track') {
      const tr = trackById(sel.id);
      if (!tr) { box.classList.add('hidden'); return; }
      box.append(
        el('h3', { textContent: `Track ${tr.name}` }),
        el('label', { class: 'field', textContent: 'Angle' }),
        sliderRow(tr.angle, -180, 180, 5, '°', (v, done) => { tr.angle = v; live(done); }, locked),
        el('label', { class: 'field', textContent: 'Length' }),
        sliderRow(tr.length, 2, 30, 0.5, 'm', (v, done) => {
          tr.length = v;
          for (const c of scene.carts) if (c.trackId === tr.id) c.s0 = round2(clamp(c.s0, scene.cartSize / 2, tr.length - scene.cartSize / 2));
          for (const g of scene.gates) if (g.trackId === tr.id) g.s = Math.min(g.s, tr.length);
          live(done);
        }, locked),
        el('p', { class: 'note', textContent: 'Tip: drag the white dots at the track ends to turn it.' }),
        el('div', { class: 'inspect-actions' },
          el('button', { class: 'danger', textContent: 'Remove track', disabled: locked, onclick: () => removeSel() }),
          el('button', { textContent: 'Done', onclick: () => { st.selected = null; renderInspector(); } })));
    } else if (sel.type === 'gate') {
      const g = gateById(sel.id);
      if (!g) { box.classList.add('hidden'); return; }
      const tr = trackById(g.trackId);
      box.append(
        el('h3', { textContent: '🚦 Photogate' }),
        el('label', { class: 'field', textContent: `Position on track ${tr.name}` }),
        sliderRow(g.s, 0, tr.length, 0.1, 'm', (v) => { g.s = round2(v); computeGateTimes(); save(); inspectorKey = ''; }, false),
        el('label', { class: 'field', textContent: 'Carts timed so far' }),
        el('ol', { class: 'passes', id: 'passList' }),
        el('div', { class: 'inspect-actions' },
          el('button', { class: 'danger', textContent: 'Remove gate', onclick: () => removeSel() }),
          el('button', { textContent: 'Done', onclick: () => { st.selected = null; renderInspector(); } })));
      updateInspectorLive();
    }
  }

  // Gate pass list updates as time moves.
  function updateInspectorLive() {
    const sel = st.selected;
    if (!sel || sel.type !== 'gate') return;
    const list = document.getElementById('passList');
    if (!list) return;
    const passes = (st.gateTimes.get(sel.id) || []).filter((e) => e.t <= st.t + 1e-9);
    const key = sel.id + ':' + passes.length;
    if (key === inspectorKey) return;
    inspectorKey = key;
    list.innerHTML = passes.length ? '' : '<li style="list-style:none;margin-left:-18px;color:#6b7280">None yet</li>';
    for (const e of passes) list.append(el('li', { textContent: `Cart ${(cartById(e.id) || {}).name} at ${e.t.toFixed(2)} s` }));
  }

  // While a slider moves, re-simulate; on release, commit fully.
  function live(done) {
    if (done) { changed(); return; }
    sim = CV.simulate(scene);
    computeGateTimes();
    setTime(0);
  }

  function removeSel() {
    const s = st.selected;
    if (!s) return;
    if (s.type === 'gate') { scene.gates = scene.gates.filter((g) => g.id !== s.id); }
    else if (!st.editable) return;
    else if (s.type === 'cart') scene.carts = scene.carts.filter((c) => c.id !== s.id);
    else if (s.type === 'track') {
      scene.tracks = scene.tracks.filter((t) => t.id !== s.id);
      scene.carts = scene.carts.filter((c) => c.trackId !== s.id);
    }
    st.selected = null;
    changed();
  }

  // ---------- settings ----------
  $('#settingsBtn').onclick = () => {
    const box = $('#settings');
    const show = box.classList.contains('hidden');
    box.classList.toggle('hidden', !show);
    if (show) {
      st.selected = null; renderInspector();
      if (panels.predict) setPanel('predict', false);
      $('#cartSize').value = String(scene.cartSize);
      $('#ends').value = scene.ends;
      $('#cartSize').disabled = $('#ends').disabled = !st.editable;
    }
  };
  $('#cartSize').onchange = (e) => { scene.cartSize = +e.target.value; changed(); };
  $('#ends').onchange = (e) => { scene.ends = e.target.value; changed(); };

  // ---------- stopwatch (runs on simulation time) ----------
  const fmtSW = (t) => {
    const m = Math.floor(t / 60), s = t - m * 60;
    return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
  };
  function syncStopwatch() {
    $('#swDisplay').textContent = fmtSW(sw.elapsed);
    const go = $('#swStart');
    go.textContent = sw.running ? 'Stop' : 'Start';
    go.classList.toggle('running', sw.running);
  }
  function resetStopwatch() {
    sw.running = false; sw.elapsed = 0; sw.laps = [];
    $('#swLaps').innerHTML = '';
    syncStopwatch();
  }
  $('#swStart').onclick = () => {
    sw.running = !sw.running;
    if (sw.running && !st.playing) toast('The stopwatch counts while the carts are moving. Press ▶.');
    syncStopwatch();
  };
  $('#swLap').onclick = () => {
    sw.laps.push(sw.elapsed);
    $('#swLaps').append(el('li', { textContent: fmtSW(sw.elapsed) }));
    $('#swLaps').scrollTop = 1e6;
  };
  $('#swReset').onclick = resetStopwatch;
  (function dragStopwatch() {
    const box = $('#stopwatch'), grip = box.querySelector('.sw-body');
    let d = null;
    grip.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = box.getBoundingClientRect(), b = $('#bench').getBoundingClientRect();
      d = { dx: e.clientX - r.left, dy: e.clientY - r.top, b };
      try { grip.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }
    });
    grip.addEventListener('pointermove', (e) => {
      if (!d) return;
      const x = clamp(e.clientX - d.b.left - d.dx, 0, d.b.width - box.offsetWidth);
      const y = clamp(e.clientY - d.b.top - d.dy, 0, d.b.height - box.offsetHeight);
      box.style.left = x + 'px'; box.style.top = y + 'px'; box.style.bottom = 'auto';
    });
    grip.addEventListener('pointerup', () => { d = null; });
  })();

  // ---------- prediction ----------
  function resetPrediction() {
    pred.locked = false;
    pred.showMath = false;
    st.editable = true;
    st.picking = false;
    syncTools();
  }

  function renderPredict() {
    const body = $('#predictBody');
    body.innerHTML = '';
    const carts = CV.validCarts(scene);
    if (carts.length < 2) {
      body.append(el('p', { class: 'note', textContent: 'Put at least two carts on the bench to make a prediction.' }));
      return;
    }
    if (!carts.includes(cartById(pred.a))) pred.a = carts[0].id;
    if (!carts.includes(cartById(pred.b)) || pred.b === pred.a) pred.b = carts.find((c) => c.id !== pred.a).id;

    if (!pred.locked) {
      const pick = (val, onChange) => {
        const s = el('select');
        for (const c of carts) s.append(new Option(`Cart ${c.name}`, c.id));
        s.value = val;
        s.onchange = () => onChange(+s.value);
        return s;
      };
      body.append(el('div', { class: 'pair' },
        pick(pred.a, (v) => { pred.a = v; if (pred.b === v) pred.b = carts.find((c) => c.id !== v).id; renderPredict(); }),
        el('span', { textContent: '&' }),
        pick(pred.b, (v) => { pred.b = v; if (pred.a === v) pred.a = carts.find((c) => c.id !== v).id; renderPredict(); })));
      const radios = el('div', { class: 'radios' });
      radios.innerHTML = `
        <label><input type="radio" name="meets" value="1" ${pred.meets ? 'checked' : ''}> They will crash 💥</label>
        <label><input type="radio" name="meets" value="0" ${pred.meets ? '' : 'checked'}> They won't crash</label>`;
      radios.querySelectorAll('input').forEach((r) => (r.onchange = () => { pred.meets = r.value === '1'; st.picking = false; syncTools(); renderPredict(); }));
      body.append(radios);

      const btn = el('button', { class: 'primary wide', textContent: 'Lock it in 🔒' });
      const ready = () => !pred.meets || (pred.tp !== '' && isFinite(+pred.tp) && +pred.tp >= 0 && pred.px != null);
      if (pred.meets) {
        const i = el('input', { type: 'number', step: 'any', min: '0', value: pred.tp, placeholder: '?' });
        i.oninput = () => { pred.tp = i.value; btn.disabled = !ready(); };
        body.append(el('label', { class: 'field', textContent: 'When? ⏱️' }), el('div', { class: 'with-unit' }, i, el('span', { class: 'unit', textContent: 'seconds' })));
        body.append(el('label', { class: 'field', textContent: 'Where? 📍' }));
        const pinBtn = el('button', {
          class: 'pin-btn' + (st.picking ? ' active' : ''),
          textContent: st.picking ? 'Click the bench…' : pred.px == null ? 'Drop a pin on the bench' : 'Move my pin',
        });
        pinBtn.onclick = () => { st.picking = !st.picking; syncTools(); renderPredict(); };
        body.append(pinBtn);
      }
      btn.disabled = !ready();
      btn.onclick = () => {
        pred.locked = true;
        pred.tp_n = +pred.tp;
        pred.showMath = false;
        st.picking = false;
        st.editable = false;
        st.selected = null;
        if (['track', 'cart', 'delete'].includes(st.tool)) st.tool = 'move';
        setTime(0);
        renderInspector();
        syncTools();
        renderPredict();
      };
      body.append(btn);
      return;
    }

    const A = cartById(pred.a), B = cartById(pred.b);
    body.append(el('p', {
      class: 'summary',
      innerHTML: pred.meets
        ? `You said <b>${A.name}</b> and <b>${B.name}</b> crash at <b>${pred.tp_n} s</b>, at your pin.`
        : `You said <b>${A.name}</b> and <b>${B.name}</b> won't crash.`,
    }));
    body.append(el('div', { id: 'result' }), el('div', { id: 'math' }));
    const mathBtn = el('button', { id: 'mathBtn', textContent: pred.showMath ? 'Hide the math' : 'Show the math' });
    mathBtn.onclick = () => { pred.showMath = !pred.showMath; renderPredict(); };
    const again = el('button', { textContent: 'Try again ↺' });
    again.onclick = () => { resetPrediction(); setTime(0); setPlaying(false); renderPredict(); };
    body.append(el('div', { class: 'actions' }, mathBtn, again));
    lastResultKey = '';
    updateResult();
  }

  // The textbook answer, assuming both carts keep their starting velocity.
  function textbook(A, B) {
    const ta = trackById(A.trackId), tb = trackById(B.trackId);
    const D = scene.cartSize;
    if (ta === tb) {
      const sgn = Math.sign(B.s0 - A.s0) || 1;
      const gap = B.s0 - A.s0 - sgn * D;
      const dv = A.v - B.v;
      const t = Math.abs(dv) < 1e-9 ? null : gap / dv;
      if (t == null || t < -1e-9) return { kind: 'same', t: null, sgn, dv };
      return { kind: 'same', t: Math.max(0, t), p: CV.pointOn(ta, A.s0 + A.v * t + (sgn * D) / 2), sgn, dv };
    }
    const X = CV.crossing(ta, tb);
    if (!X) return { kind: 'parallel' };
    const tA = Math.abs(A.v) < 1e-9 ? null : (X.sA - A.s0) / A.v;
    const tB = Math.abs(B.v) < 1e-9 ? null : (X.sB - B.s0) / B.v;
    const res = { kind: 'cross', X, tA, tB };
    if (X.within && tA != null && tB != null && tA >= 0 && tB >= 0 && Math.abs(tA - tB) < SAME_T) { res.t = (tA + tB) / 2; res.p = X; }
    return res;
  }

  let lastResultKey = '';
  function updateResult() {
    if (!pred.locked) return;
    const box = document.getElementById('result');
    if (!box) return;
    const m = CV.meeting(sim, pred.a, pred.b);
    const revealed = m ? st.t >= m.t - 1e-6 : st.t >= sim.tEnd - 1e-6;
    const mathBtn = document.getElementById('mathBtn');
    if (mathBtn) mathBtn.style.display = revealed ? '' : 'none';
    const key = revealed ? 'shown' : 'hidden';
    if (key === lastResultKey) return;
    lastResultKey = key;
    if (!revealed) {
      box.className = 'result pending';
      box.innerHTML = 'Press <b>▶</b> to find out!';
      document.getElementById('math').innerHTML = '';
      return;
    }
    const g = grade(m);
    box.className = `result ${g.cls}`;
    box.innerHTML = `<div class="result-title">${g.title}</div>${g.detail || ''}`;
    document.getElementById('math').innerHTML = pred.showMath ? mathHtml(m) : '';
  }

  function grade(m) {
    const A = cartById(pred.a), B = cartById(pred.b);
    if (!m) {
      const cl = CV.closest(sim, pred.a, pred.b);
      const miss = `<p>Closest they got: <b>${f2(Math.max(0, cl.d - scene.cartSize))} m</b> apart at ${f2(cl.t)} s.</p>`;
      return pred.meets
        ? { cls: 'bad', title: 'Whoosh! They missed.', detail: miss }
        : { cls: 'good', title: '🎉 Correct! No crash.', detail: miss };
    }
    if (!pred.meets) return { cls: 'bad', title: 'Oops, they crashed!', detail: `<p>💥 At ${f2(m.t)} s.</p>` };
    const dt = Math.abs(pred.tp_n - m.t);
    const dp = Math.hypot(pred.px - m.x, pred.py - m.y);
    const F = textbook(A, B);
    const okT = (d, t) => d <= Math.max(0.1, 0.03 * t);
    let good = okT(dt, m.t) && dp <= 0.35;
    if (!good && F.t != null && okT(Math.abs(pred.tp_n - F.t), F.t) && Math.hypot(pred.px - F.p.x, pred.py - F.p.y) <= 0.35) good = true;
    const close = dt <= Math.max(0.4, 0.1 * m.t) && dp <= 1;
    const cls = good ? 'good' : close ? 'close' : 'bad';
    const title = good ? '🎉 Spot on!' : close ? '👍 So close!' : '🤔 Not quite';
    let detail = `<table class="cmp">
        <tr><th></th><th>You</th><th>Actual</th></tr>
        <tr><td>When</td><td>${f2(pred.tp_n)} s</td><td>${f2(m.t)} s</td></tr>
        <tr><td>Pin was off by</td><td colspan="2">${f2(dp)} m</td></tr>
      </table>`;
    if (F.t != null && Math.abs(F.t - m.t) > 0.05) {
      detail += `<p>The carts are ${f2(scene.cartSize)} m long, so their bumpers touched a little early (${f2(m.t)} s instead of ${f2(F.t)} s).</p>`;
    }
    return { cls, title, detail };
  }

  function mathHtml(m) {
    const A = cartById(pred.a), B = cartById(pred.b);
    const ta = trackById(A.trackId), tb = trackById(B.trackId);
    const F = textbook(A, B);
    const D = scene.cartSize;
    const term = (c) => `${f2(c.s0)} ${c.v < 0 ? '−' : '+'} ${f2(Math.abs(c.v))}t`;
    const sa = `s<sub>${A.name}</sub>`, sb = `s<sub>${B.name}</sub>`;
    let h = `<p>Constant velocity means position changes the same amount every second: <b>s = s₀ + v·t</b>.</p>`;
    if (F.kind === 'same') {
      h += `<div class="eq">${sa} = ${term(A)}</div><div class="eq">${sb} = ${term(B)}</div>
        <p>They touch when their centres are one cart length (${f2(D)} m) apart:</p>
        <div class="eq">${sb} − ${sa} = ${F.sgn > 0 ? '' : '−'}${f2(D)}</div>`;
      h += F.t == null
        ? `<p>The gap between them never shrinks, so they never crash.</p>`
        : `<div class="eq">t = (${signed(B.s0)} − ${paren(A.s0)} ${F.sgn > 0 ? '−' : '+'} ${f2(D)}) ÷ (${signed(A.v)} − ${paren(B.v)}) = <b>${f2(F.t)} s</b></div>`;
    } else if (F.kind === 'parallel') {
      h += `<p>Tracks ${ta.name} and ${tb.name} are parallel, so the carts' paths never cross.</p>`;
    } else {
      const X = F.X;
      h += X.within
        ? `<p>The tracks cross ${f2(X.sA)} m along track ${ta.name} and ${f2(X.sB)} m along track ${tb.name}. Time for each cart to get there = distance to go ÷ speed:</p>`
        : `<p>These tracks only cross beyond their ends, so the carts can't meet at a crossing.</p>`;
      if (X.within) {
        const line = (c, sx, tt) => tt == null ? `<p>Cart ${c.name} isn't moving.</p>`
          : `<div class="eq">t<sub>${c.name}</sub> = (${signed(sx)} − ${paren(c.s0)}) ÷ ${paren(c.v)} = <b>${f2(tt)} s</b></div>${tt < 0 ? `<p>Negative: cart ${c.name} is heading away from the crossing.</p>` : ''}`;
        h += line(A, X.sA, F.tA) + line(B, X.sB, F.tB);
        if (F.tA != null && F.tB != null && F.tA >= 0 && F.tB >= 0) {
          const diff = Math.abs(F.tA - F.tB);
          h += diff < SAME_T ? `<p>Same time, so they crash at the crossing! 💥</p>`
            : `<p>Cart ${F.tA < F.tB ? A.name : B.name} gets there ${f2(diff)} s first. They only crash if it's still in the way when the other arrives.</p>`;
        }
      }
    }
    const tbFailed = (m && F.t == null && F.kind !== 'cross') || (!m && F.t != null);
    if (tbFailed) h += `<p class="warn-note">Something else happened first (a cart hit an end or another cart), so it didn't keep its starting velocity.</p>`;
    return `<div class="math">${h}</div>`;
  }

  // ---------- canvas sizing ----------
  function resize() {
    dpr = window.devicePixelRatio || 1;
    const b = $('#bench');
    const first = W === 0;
    W = b.clientWidth; H = b.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    if (first && W > 0) { fit(); placeMeter(true); }
    resizeGraph();
  }
  function resizeGraph() {
    const box = $('.graph-box');
    GW = box.clientWidth; GH = box.clientHeight;
    graphCanvas.width = Math.round(GW * dpr); graphCanvas.height = Math.round(GH * dpr);
    graphCanvas.style.width = GW + 'px'; graphCanvas.style.height = GH + 'px';
  }
  new ResizeObserver(resize).observe($('#bench'));
  function fit() { if (W > 0) st.view = CV.fitView(scene, W, H); }

  // ---------- bench interaction ----------
  let drag = null;
  const pointer = (e, elx) => { const r = elx.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function distToSeg(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  }

  function hitTest(p, { handles = true } = {}) {
    const cam = CV.camera(st.view, W, H);
    const edit = handles && st.editable && st.t === 0 && st.tool === 'move';
    if (st.meter.on && st.tool === 'move') {
      const a = cam.toPx(st.meter.x1, st.meter.y1), b = cam.toPx(st.meter.x2, st.meter.y2);
      if (Math.hypot(p.x - a.x, p.y - a.y) <= 11) return { type: 'meter1' };
      if (Math.hypot(p.x - b.x, p.y - b.y) <= 11) return { type: 'meter2' };
      if (distToSeg(p, a, b) <= 10) return { type: 'meter' };
    }
    const shapes = CV.cartShapes(scene, sim, cam, st.t);
    if (edit) for (const s of shapes.slice().reverse()) if (Math.hypot(p.x - s.tip.x, p.y - s.tip.y) <= 11) return { type: 'vel', cart: s.cart };
    for (const s of shapes.slice().reverse()) {
      const dx = p.x - s.p.x, dy = p.y - s.p.y;
      const lx = dx * Math.cos(-s.ang) - dy * Math.sin(-s.ang), ly = dx * Math.sin(-s.ang) + dy * Math.cos(-s.ang);
      if (Math.abs(lx) <= s.len / 2 + 4 && Math.abs(ly) <= s.wid / 2 + 5) return { type: 'cart', cart: s.cart };
    }
    for (const g of scene.gates.slice().reverse()) {
      const gg = CV.gateGeom(scene, g, cam);
      if (!gg) continue;
      const dx = p.x - gg.p.x, dy = p.y - gg.p.y;
      const lx = dx * Math.cos(-gg.ang) - dy * Math.sin(-gg.ang), ly = dx * Math.sin(-gg.ang) + dy * Math.cos(-gg.ang);
      if (Math.abs(lx) <= 9 && Math.abs(ly) <= gg.tw / 2 + 18) return { type: 'gate', gate: g };
    }
    for (const tr of scene.tracks.slice().reverse()) {
      const a = cam.toPx(tr.x, tr.y), e = CV.trackEnd(tr), b = cam.toPx(e.x, e.y);
      if (edit && Math.hypot(p.x - a.x, p.y - a.y) <= 11) return { type: 'end0', track: tr };
      if (edit && Math.hypot(p.x - b.x, p.y - b.y) <= 11) return { type: 'end1', track: tr };
    }
    const tw = CV.trackWidth(cam.k);
    for (const tr of scene.tracks.slice().reverse()) {
      const a = cam.toPx(tr.x, tr.y), e = CV.trackEnd(tr), b = cam.toPx(e.x, e.y);
      if (distToSeg(p, a, b) <= tw / 2 + 4) return { type: 'track', track: tr };
    }
    return null;
  }

  function projectToTrack(w, tr, margin) {
    const u = CV.dir(tr);
    const s = clamp((w.x - tr.x) * u.x + (w.y - tr.y) * u.y, margin, Math.max(margin, tr.length - margin));
    const p = CV.pointOn(tr, s);
    return { s, d: Math.hypot(w.x - p.x, w.y - p.y) };
  }
  function nearestTrack(w, current, margin) {
    let tr = current, best = current ? projectToTrack(w, current, margin) : { d: Infinity };
    for (const o of scene.tracks) {
      if (o === current) continue;
      const pr = projectToTrack(w, o, margin);
      if ((!current || pr.d * st.view.k < 16) && pr.d < best.d) { tr = o; best = pr; }
    }
    return { tr, ...best };
  }
  function roomFor(trackId, s, ignore) {
    for (const c of scene.carts) {
      if (c === ignore || c.trackId !== trackId) continue;
      if (Math.abs(c.s0 - s) < scene.cartSize - 1e-6) return false;
    }
    return true;
  }

  canvas.addEventListener('pointerdown', (e) => {
    const p = pointer(e, canvas);
    const cam = CV.camera(st.view, W, H);
    const w = cam.toWorld(p.x, p.y);
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }
    $('#settings').classList.add('hidden');
    if (e.button !== 0) { drag = { type: 'pan', p0: p, view0: { ...st.view } }; return; }

    if (st.picking) {
      pred.px = round2(snap(w.x, 0.1)); pred.py = round2(snap(w.y, 0.1));
      st.picking = false;
      syncTools();
      renderPredict();
      return;
    }
    const tool = st.tool;
    if (tool === 'track' && st.editable) {
      const x = snap(w.x, 0.5), y = snap(w.y, 0.5);
      const used = new Set(scene.tracks.map((t) => t.name));
      let n = 1; while (used.has(String(n))) n++;
      st.preview = { x, y, angle: 0, length: 0, name: String(n) };
      drag = { type: 'draw' };
      return;
    }
    const h = hitTest(p);
    if (tool === 'cart' && st.editable) {
      const tr = h && h.track ? h.track : h && h.cart ? trackById(h.cart.trackId) : h && h.gate ? trackById(h.gate.trackId) : null;
      if (!tr) { toast('Click on a track to add a cart.'); return; }
      if (scene.carts.length >= 8) { toast('That’s plenty of carts (8 max).'); return; }
      const s = round2(snap(projectToTrack(w, tr, scene.cartSize / 2).s, 0.1));
      if (!roomFor(tr.id, s)) { toast('No room there. Try an empty spot.'); return; }
      const c = CV.addCart(scene, { trackId: tr.id, s0: s, v: 1 });
      st.selected = { type: 'cart', id: c.id };
      changed();
      return;
    }
    if (tool === 'gate') {
      const tr = h && h.track ? h.track : h && h.cart ? trackById(h.cart.trackId) : null;
      if (!tr) { toast('Click on a track to add a photogate.'); return; }
      const g = { id: scene.nextId++, trackId: tr.id, s: round2(snap(projectToTrack(w, tr, 0).s, 0.1)) };
      scene.gates.push(g);
      st.selected = { type: 'gate', id: g.id };
      computeGateTimes(); save(); renderInspector();
      return;
    }
    if (tool === 'delete' && st.editable) {
      if (!h) return;
      if (h.cart) st.selected = { type: 'cart', id: h.cart.id };
      else if (h.gate) st.selected = { type: 'gate', id: h.gate.id };
      else if (h.track) st.selected = { type: 'track', id: h.track.id };
      else return;
      removeSel();
      return;
    }

    // move tool
    if (st.editable && st.t > 0 && h && (h.cart || h.track)) setTime(0);
    if (!h) {
      if (st.selected) { st.selected = null; renderInspector(); }
      drag = { type: 'pan', p0: p, view0: { ...st.view } };
      canvas.style.cursor = 'grabbing';
      return;
    }
    setPlaying(false);
    if (h.type.startsWith('meter')) {
      st.selected = { type: 'meter' }; renderInspector();
      drag = { type: h.type, w0: w, m0: { ...st.meter } };
      return;
    }
    if (h.cart) st.selected = { type: 'cart', id: h.cart.id };
    else if (h.gate) st.selected = { type: 'gate', id: h.gate.id };
    else st.selected = { type: 'track', id: h.track.id };
    renderInspector();
    if (h.type === 'gate') { drag = { type: 'gate', gate: h.gate }; return; }
    if (!st.editable) return;
    if (h.type === 'cart') drag = { type: 'cart', cart: h.cart };
    else if (h.type === 'vel') drag = { type: 'vel', cart: h.cart };
    else if (h.type === 'track') drag = { type: 'track', track: h.track, w0: w, x0: h.track.x, y0: h.track.y };
    else drag = { type: h.type, track: h.track, end: CV.trackEnd(h.track), start: { x: h.track.x, y: h.track.y } };
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointer(e, canvas);
    const cam = CV.camera(st.view, W, H);
    const w = cam.toWorld(p.x, p.y);
    if (st.picking) st.hoverWorld = { x: snap(w.x, 0.1), y: snap(w.y, 0.1) };
    if (!drag) {
      if (st.picking || st.tool !== 'move') return;
      const h = hitTest(p);
      canvas.style.cursor = !h ? 'grab' : h.type === 'vel' ? 'ew-resize' : 'pointer';
      return;
    }
    const D = scene.cartSize;
    switch (drag.type) {
      case 'pan':
        st.view.cx = drag.view0.cx - (p.x - drag.p0.x) / st.view.k;
        st.view.cy = drag.view0.cy + (p.y - drag.p0.y) / st.view.k;
        return;
      case 'draw': {
        const pv = st.preview;
        const vx = w.x - pv.x, vy = w.y - pv.y;
        pv.angle = snap((Math.atan2(vy, vx) * 180) / Math.PI, e.shiftKey ? 1 : 5);
        pv.length = clamp(snap(Math.hypot(vx, vy), 0.5), 0, 40);
        return;
      }
      case 'meter1': case 'meter2': case 'meter': {
        const m = st.meter, m0 = drag.m0;
        if (drag.type === 'meter') {
          const dx = snap(w.x - drag.w0.x, 0.05), dy = snap(w.y - drag.w0.y, 0.05);
          m.x1 = round2(m0.x1 + dx); m.y1 = round2(m0.y1 + dy); m.x2 = round2(m0.x2 + dx); m.y2 = round2(m0.y2 + dy);
        } else {
          const key = drag.type === 'meter1' ? 1 : 2;
          m['x' + key] = round2(snap(w.x, 0.05)); m['y' + key] = round2(snap(w.y, 0.05));
        }
        return;
      }
      case 'gate': {
        const g = drag.gate;
        const nt = nearestTrack(w, trackById(g.trackId), 0);
        g.trackId = nt.tr.id;
        g.s = round2(clamp(snap(nt.s, 0.1), 0, nt.tr.length));
        computeGateTimes();
        updateInspectorLive();
        return;
      }
      case 'cart': {
        const c = drag.cart;
        const nt = nearestTrack(w, trackById(c.trackId), D / 2);
        const s = round2(clamp(snap(nt.s, 0.1), D / 2, nt.tr.length - D / 2));
        if (!roomFor(nt.tr.id, s, c)) return;
        c.trackId = nt.tr.id; c.s0 = s;
        break;
      }
      case 'vel': {
        const c = drag.cart, tr = trackById(c.trackId), u = CV.dir(tr), at = CV.pointOn(tr, c.s0);
        c.v = round2(clamp(snap((w.x - at.x) * u.x + (w.y - at.y) * u.y, 0.1), -5, 5));
        break;
      }
      case 'track':
        drag.track.x = round2(drag.x0 + snap(w.x - drag.w0.x, 0.5));
        drag.track.y = round2(drag.y0 + snap(w.y - drag.w0.y, 0.5));
        break;
      default: { // end0 / end1
        const tr = drag.track;
        const fixed = drag.type === 'end1' ? drag.start : drag.end;
        const vx = drag.type === 'end1' ? w.x - fixed.x : fixed.x - w.x;
        const vy = drag.type === 'end1' ? w.y - fixed.y : fixed.y - w.y;
        const angle = snap((Math.atan2(vy, vx) * 180) / Math.PI, e.shiftKey ? 1 : 5);
        tr.angle = ((((angle + 180) % 360) + 360) % 360) - 180;
        tr.length = clamp(snap(Math.hypot(vx, vy), 0.5), Math.max(2, D * 2), 40);
        if (drag.type === 'end0') {
          const u = CV.dir(tr);
          tr.x = round2(fixed.x - u.x * tr.length);
          tr.y = round2(fixed.y - u.y * tr.length);
        }
        for (const c of scene.carts) if (c.trackId === tr.id) c.s0 = round2(clamp(c.s0, D / 2, tr.length - D / 2));
        for (const g of scene.gates) if (g.trackId === tr.id) g.s = Math.min(g.s, tr.length);
      }
    }
    sim = CV.simulate(scene);
    computeGateTimes();
    setTime(0);
  });

  const endDrag = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.type === 'pan') { syncTools(); return; }
    if (d.type === 'draw') {
      const pv = st.preview;
      st.preview = null;
      if (pv.length < 2) { toast('Drag farther to draw a track (at least 2 m).'); return; }
      if (scene.tracks.length >= 6) { toast('That’s plenty of tracks (6 max).'); return; }
      const tr = CV.addTrack(scene, { x: pv.x, y: pv.y, angle: pv.angle, length: pv.length });
      st.selected = { type: 'track', id: tr.id };
      changed();
      return;
    }
    if (d.type.startsWith('meter') || d.type === 'gate') { save(); return; }
    changed();
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => { st.hoverWorld = null; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = pointer(e, canvas);
    const cam = CV.camera(st.view, W, H);
    const w = cam.toWorld(p.x, p.y);
    const k = clamp(st.view.k * Math.exp(-e.deltaY * 0.0015), 8, 300);
    st.view = { k, cx: w.x - (p.x - W / 2) / k, cy: w.y + (p.y - H / 2) / k };
  }, { passive: false });

  // graph
  graphCanvas.addEventListener('pointermove', (e) => { st.hover = pointer(e, graphCanvas); });
  graphCanvas.addEventListener('pointerleave', () => { st.hover = null; });
  document.querySelectorAll('.tab').forEach((b) => (b.onclick = () => {
    st.graph = b.dataset.graph;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
  }));

  // ---------- playback ----------
  function setPlaying(on) {
    st.playing = on && sim && sim.tEnd > 0;
    const b = $('#playBtn');
    b.textContent = st.playing ? '❚❚' : '▶';
    b.classList.toggle('playing', st.playing);
  }
  function togglePlay() {
    if (!st.playing && st.t >= sim.tEnd - 1e-6) setTime(0);
    setPlaying(!st.playing);
  }
  $('#playBtn').onclick = togglePlay;
  $('#resetBtn').onclick = () => { setPlaying(false); setTime(0); };
  $('#scrub').oninput = (e) => {
    setPlaying(false);
    const v = +e.target.value;
    setTime(v >= sim.tEnd - 0.006 ? sim.tEnd : v);
  };
  $('#speed').onchange = (e) => (st.speed = +e.target.value);

  const presetSel = $('#presetSelect');
  PRESETS.forEach((p, i) => presetSel.append(new Option(p.name, i)));
  presetSel.onchange = () => { if (presetSel.value !== '') loadPreset(PRESETS[+presetSel.value]); presetSel.value = ''; };
  $('#helpBtn').onclick = () => $('#help').classList.remove('hidden');
  $('#help').onclick = (e) => { if (e.target.id === 'help') $('#help').classList.add('hidden'); };

  const KEYS = { v: 'move', t: 'track', c: 'cart', g: 'gate', x: 'delete' };
  window.addEventListener('keydown', (e) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); togglePlay(); }
    else if (KEYS[k]) setTool(KEYS[k]);
    else if (k === 's') toggle('stopwatch');
    else if (k === 'm') toggle('meter');
    else if (k === 'r') { setPlaying(false); setTime(0); }
    else if (k === 'escape') {
      $('#help').classList.add('hidden'); $('#settings').classList.add('hidden');
      if (st.picking) { st.picking = false; syncTools(); renderPredict(); }
      else { st.selected = null; renderInspector(); setTool('move'); }
    } else if ((k === 'delete' || k === 'backspace') && st.selected) { e.preventDefault(); removeSel(); }
  });

  // ---------- main loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (st.playing) {
      const prev = st.t;
      let next = st.t + dt * st.speed;
      const stop = sim.events.find((ev) => ev.type === 'collide' && ev.t > st.t + 1e-6 && ev.t <= next);
      if (stop) { next = stop.t; setPlaying(false); }
      if (next >= sim.tEnd) { next = sim.tEnd; setPlaying(false); }
      setTime(next);
      if (sw.running) sw.elapsed += st.t - prev;
    }
    if (panels.stopwatch) $('#swDisplay').textContent = fmtSW(sw.elapsed);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    CV.drawWorld(ctx, scene, sim, st, W, H);
    if (panels.graph) {
      gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      CV.drawGraph(gctx, scene, sim, st, GW, GH);
    }
    updateResult();
    updateInspectorLive();
    requestAnimationFrame(frame);
  }

  // ---------- start ----------
  resize();
  if (load()) { changed(); fit(); } else loadPreset(PRESETS[0]);
  syncStopwatch();
  syncTools();
  requestAnimationFrame(frame);
})();
