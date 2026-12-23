// Constant Velocity Carts — UI, input, prediction and playback.
(function () {
  'use strict';
  const CV = window.CV;
  const STORE = 'cv-carts-v1';
  const $ = (s) => document.querySelector(s);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const snap = (v, step) => Math.round(v / step) * step;
  const f2 = (v) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
  const signed = (v) => (v < 0 ? `−${f2(-v)}` : f2(v));
  const paren = (v) => (v < 0 ? `(−${f2(-v)})` : f2(v)); // for a value after a minus sign

  const PRESETS = [
    { name: 'Head-on', trackCount: 1, carts: [{ x0: 2, v: 1.5 }, { x0: 10, v: -0.5 }] },
    { name: 'Catching up', trackCount: 1, carts: [{ x0: 0, v: 2 }, { x0: 6, v: 0.5 }] },
    { name: 'Passing on two tracks', trackCount: 2, carts: [{ track: 0, x0: 0, v: 1 }, { track: 1, x0: 15, v: -2 }] },
    { name: 'Three carts, one track', trackCount: 1, carts: [{ x0: 1, v: 1 }, { x0: 9, v: 0 }, { x0: 17, v: -2 }] },
    { name: 'Never meet (open ends)', trackCount: 1, ends: 'off', carts: [{ x0: 2, v: 1 }, { x0: 8, v: 1 }] },
    { name: 'Negative positions', trackCount: 1, min: -10, max: 10, carts: [{ x0: -8, v: 2 }, { x0: 6, v: -1.5 }] },
    { name: 'Real carts (0.5 m long)', trackCount: 1, cartLength: 0.5, carts: [{ x0: 1, v: 1.2 }, { x0: 12, v: -0.8 }] },
  ];

  let scene = CV.newScene();
  let sim = null;
  const pred = { a: null, b: null, meets: true, tp: '', xp: '', locked: false, showMath: false };
  const st = {
    t: 0, playing: false, speed: 1, showArrows: true, showMap: false, pauseMeet: true,
    fullGraph: false, graph: 'x', selected: null, hover: null, editable: true, prediction: pred,
  };

  const trackCanvas = $('#trackCanvas'), tctx = trackCanvas.getContext('2d');
  const graphCanvas = $('#graphCanvas'), gctx = graphCanvas.getContext('2d');
  let dpr = 1, TW = 0, TH = 0, GW = 0, GH = 0;
  let lay = null;

  // ---------- scene ----------
  function loadPreset(p) {
    scene = Object.assign(CV.newScene(), { min: 0, max: 20, cartLength: 0, ends: 'stop' }, {
      min: p.min ?? 0, max: p.max ?? 20, trackCount: p.trackCount, cartLength: p.cartLength ?? 0, ends: p.ends ?? 'stop',
    });
    for (const c of p.carts) CV.addCart(scene, { track: 0, ...c });
    resetPrediction();
    st.selected = null;
    changed(true);
  }

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ scene, display: { showArrows: st.showArrows, showMap: st.showMap, pauseMeet: st.pauseMeet } }));
    } catch (_) { /* storage unavailable */ }
  }

  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(STORE));
      if (!d || !d.scene || !Array.isArray(d.scene.carts)) return false;
      scene = Object.assign(CV.newScene(), d.scene);
      Object.assign(st, d.display || {});
      return true;
    } catch (_) { return false; }
  }

  // Call after any change to the setup.
  function changed(structural) {
    sim = CV.simulate(scene);
    setTime(0);
    st.playing = false;
    syncPlay();
    const problems = CV.validate(scene);
    $('#problems').innerHTML = problems.map((p) => `<div>⚠ ${p}</div>`).join('');
    if (structural) { renderSetup(); renderPredict(); }
    resizeTracks();
    save();
  }

  function setTime(t) {
    st.t = clamp(t, 0, sim ? sim.tEnd : 0);
    $('#clock').textContent = st.t.toFixed(2);
    const sc = $('#scrub');
    sc.max = Math.max(0.01, sim ? sim.tEnd : 0.01);
    sc.value = st.t;
  }

  // ---------- setup panel ----------
  let inputRefs = {};
  function renderSetup() {
    $('#trackCount').value = scene.trackCount;
    $('#cartLength').value = String(scene.cartLength);
    $('#rangeMin').value = scene.min;
    $('#rangeMax').value = scene.max;
    $('#ends').value = scene.ends;
    const locked = !st.editable;
    for (const id of ['trackCount', 'cartLength', 'rangeMin', 'rangeMax', 'ends', 'addCart']) $('#' + id).disabled = locked;
    $('#addCart').disabled = locked || scene.carts.length >= 8;

    const list = $('#cartList');
    list.innerHTML = '';
    inputRefs = {};
    for (const c of scene.carts) {
      const row = document.createElement('div');
      row.className = 'cart-row' + (st.selected === c.id ? ' selected' : '');
      const name = document.createElement('button');
      name.className = 'swatch';
      name.style.setProperty('--c', c.color);
      name.textContent = c.name;
      name.title = 'Select';
      name.onclick = () => { st.selected = c.id; renderSetup(); };

      const track = document.createElement('select');
      for (let k = 0; k < scene.trackCount; k++) track.append(new Option(`${k + 1}`, k));
      track.value = Math.min(c.track, scene.trackCount - 1);
      track.onchange = () => { c.track = +track.value; changed(false); renderPredict(); };

      const x0 = numInput(c.x0, 0.1, (v) => { c.x0 = clamp(v, scene.min, scene.max); return c.x0; });
      const v = numInput(c.v, 0.1, (val) => { c.v = clamp(val, -50, 50); return c.v; });

      const del = document.createElement('button');
      del.className = 'del';
      del.textContent = '✕';
      del.title = `Remove cart ${c.name}`;
      del.onclick = () => {
        scene.carts = scene.carts.filter((o) => o !== c);
        if (st.selected === c.id) st.selected = null;
        changed(true);
      };
      for (const e of [track, x0, v, del]) e.disabled = locked;
      row.append(name, track, x0, v, del);
      list.append(row);
      inputRefs[c.id] = { x0, v };
    }
    if (!scene.carts.length) list.innerHTML = '<p class="note">No carts yet. Add one below.</p>';
    $('#lockBadge').classList.toggle('hidden', !locked);
  }

  function numInput(value, step, apply) {
    const i = document.createElement('input');
    i.type = 'number';
    i.step = step;
    i.value = +value.toFixed(2);
    i.onchange = () => {
      const v = parseFloat(i.value);
      if (isNaN(v)) { i.value = +value.toFixed(2); return; }
      value = apply(v);
      i.value = +value.toFixed(2);
      changed(false);
      renderPredict();
    };
    return i;
  }

  $('#trackCount').onchange = (e) => {
    scene.trackCount = +e.target.value;
    for (const c of scene.carts) c.track = Math.min(c.track, scene.trackCount - 1);
    changed(true);
  };
  $('#cartLength').onchange = (e) => { scene.cartLength = +e.target.value; changed(true); };
  $('#ends').onchange = (e) => { scene.ends = e.target.value; changed(true); };
  const rangeChange = () => {
    let lo = parseFloat($('#rangeMin').value), hi = parseFloat($('#rangeMax').value);
    if (isNaN(lo)) lo = scene.min;
    if (isNaN(hi)) hi = scene.max;
    lo = clamp(lo, -1000, 1000); hi = clamp(hi, -1000, 1000);
    if (hi - lo < 2) hi = lo + 2;
    scene.min = lo; scene.max = hi;
    changed(true);
  };
  $('#rangeMin').onchange = rangeChange;
  $('#rangeMax').onchange = rangeChange;
  $('#addCart').onclick = () => {
    // put it in the emptiest spot on track 1
    const L = scene.cartLength;
    const xs = scene.carts.filter((c) => c.track === 0).map((c) => c.x0).sort((a, b) => a - b);
    const pts = [scene.min + L / 2, ...xs, scene.max - L / 2];
    let best = (scene.min + scene.max) / 2, gap = -1;
    for (let i = 0; i + 1 < pts.length; i++) if (pts[i + 1] - pts[i] > gap) { gap = pts[i + 1] - pts[i]; best = (pts[i] + pts[i + 1]) / 2; }
    const c = CV.addCart(scene, { track: 0, x0: snap(best, 0.5), v: 1 });
    st.selected = c.id;
    changed(true);
  };

  // ---------- prediction ----------
  function resetPrediction() {
    pred.locked = false;
    pred.showMath = false;
    st.editable = true;
  }

  function cartById(id) { return scene.carts.find((c) => c.id === id); }

  function renderPredict() {
    const body = $('#predictBody');
    body.innerHTML = '';
    const carts = scene.carts.filter((c) => c.track < scene.trackCount);
    if (carts.length < 2) {
      body.innerHTML = '<p class="note">Add at least two carts to make a prediction.</p>';
      return;
    }
    if (!cartById(pred.a)) pred.a = carts[0].id;
    if (!cartById(pred.b) || pred.b === pred.a) pred.b = carts.find((c) => c.id !== pred.a).id;

    if (!pred.locked) {
      const pick = (val, onChange) => {
        const s = document.createElement('select');
        for (const c of carts) s.append(new Option(`Cart ${c.name}`, c.id));
        s.value = val;
        s.onchange = () => onChange(+s.value);
        return s;
      };
      const row = document.createElement('div');
      row.className = 'pair';
      row.append(pick(pred.a, (v) => { pred.a = v; if (pred.b === v) pred.b = carts.find((c) => c.id !== v).id; renderPredict(); }),
        Object.assign(document.createElement('span'), { textContent: 'and' }),
        pick(pred.b, (v) => { pred.b = v; if (pred.a === v) pred.a = carts.find((c) => c.id !== v).id; renderPredict(); }));
      body.append(row);

      const same = cartById(pred.a).track === cartById(pred.b).track;
      const verb = same ? 'collide' : 'pass each other';
      const radios = document.createElement('div');
      radios.className = 'radios';
      radios.innerHTML = `
        <label class="check"><input type="radio" name="meets" value="1" ${pred.meets ? 'checked' : ''}> They will ${verb}</label>
        <label class="check"><input type="radio" name="meets" value="0" ${pred.meets ? '' : 'checked'}> They will never meet</label>`;
      radios.querySelectorAll('input').forEach((r) => (r.onchange = () => { pred.meets = r.value === '1'; renderPredict(); }));
      body.append(radios);

      const btn = document.createElement('button');
      btn.className = 'primary wide';
      btn.textContent = 'Lock in prediction';
      if (pred.meets) {
        const grid = document.createElement('div');
        grid.className = 'grid2';
        const fld = (label, key, unit) => {
          const l = document.createElement('label');
          l.className = 'field';
          l.textContent = label;
          const wrap = document.createElement('span');
          wrap.className = 'with-unit';
          const i = document.createElement('input');
          i.type = 'number'; i.step = 'any'; i.value = pred[key]; i.placeholder = '?';
          i.oninput = () => { pred[key] = i.value; btn.disabled = !ready(); };
          wrap.append(i, Object.assign(document.createElement('span'), { textContent: unit }));
          l.append(wrap);
          return l;
        };
        grid.append(fld('When? (time)', 'tp', 's'), fld(same && scene.cartLength > 0 ? 'Where? (contact point)' : 'Where? (position)', 'xp', 'm'));
        body.append(grid);
      }
      const ready = () => !pred.meets || (pred.tp !== '' && pred.xp !== '' && isFinite(+pred.tp) && isFinite(+pred.xp));
      btn.disabled = !ready();
      btn.onclick = () => {
        pred.locked = true;
        pred.tp_n = +pred.tp; pred.xp_n = +pred.xp;
        pred.showMath = false;
        st.editable = false;
        st.selected = null;
        setTime(0);
        renderSetup();
        renderPredict();
      };
      body.append(btn);
      return;
    }

    // locked
    const A = cartById(pred.a), B = cartById(pred.b);
    const summary = document.createElement('p');
    summary.className = 'summary';
    summary.innerHTML = pred.meets
      ? `Your prediction: <b>${A.name}</b> and <b>${B.name}</b> meet at <b>t = ${pred.tp_n} s</b>, <b>x = ${pred.xp_n} m</b>.`
      : `Your prediction: <b>${A.name}</b> and <b>${B.name}</b> never meet.`;
    body.append(summary);
    const result = document.createElement('div');
    result.id = 'result';
    body.append(result);
    const math = document.createElement('div');
    math.id = 'math';
    body.append(math);
    const actions = document.createElement('div');
    actions.className = 'actions';
    const mathBtn = document.createElement('button');
    mathBtn.id = 'mathBtn';
    mathBtn.className = 'small';
    mathBtn.textContent = pred.showMath ? 'Hide the math' : 'Show the math';
    mathBtn.onclick = () => { pred.showMath = !pred.showMath; renderPredict(); };
    const again = document.createElement('button');
    again.className = 'small';
    again.textContent = 'Edit setup / new prediction';
    again.onclick = () => { resetPrediction(); setTime(0); renderSetup(); renderPredict(); };
    actions.append(mathBtn, again);
    body.append(actions);
    lastResultKey = '';
    updateResult();
  }

  let lastResultKey = '';
  function updateResult() {
    if (!pred.locked) return;
    const box = document.getElementById('result');
    if (!box) return;
    const m = CV.meeting(sim, pred.a, pred.b);
    const revealed = m ? st.t >= m.t - 1e-6 : st.t >= sim.tEnd - 1e-6;
    const key = revealed ? 'shown' : 'hidden';
    const mathBtn = document.getElementById('mathBtn');
    if (mathBtn) mathBtn.style.display = revealed ? '' : 'none';
    if (key === lastResultKey) return;
    lastResultKey = key;
    if (!revealed) {
      box.className = 'result pending';
      box.innerHTML = 'Press <b>Play</b> to test your prediction.';
      document.getElementById('math').innerHTML = '';
      return;
    }
    const g = grade(m);
    box.className = `result ${g.cls}`;
    box.innerHTML = `<div class="result-title">${g.title}</div>${g.detail || ''}`;
    document.getElementById('math').innerHTML = pred.showMath ? mathHtml(m) : '';
  }

  function grade(m) {
    if (!m) {
      return pred.meets
        ? { cls: 'bad', title: 'Not quite. They never met.', detail: '<p>You predicted they would meet.</p>' }
        : { cls: 'good', title: 'Correct! They never met.' };
    }
    const what = m.type === 'collide' ? 'collided' : 'passed each other';
    if (!pred.meets) {
      return { cls: 'bad', title: `Not quite. They ${what}.`, detail: `<p>They met at t = ${f2(m.t)} s, x = ${f2(m.x)} m.</p>` };
    }
    const dt = Math.abs(pred.tp_n - m.t), dx = Math.abs(pred.xp_n - m.x);
    const range = scene.max - scene.min;
    const tOk = dt <= Math.max(0.05, 0.02 * m.t), xOk = dx <= Math.max(0.05, 0.005 * range);
    const tClose = dt <= Math.max(0.3, 0.1 * m.t), xClose = dx <= Math.max(0.3, 0.03 * range);
    const cls = tOk && xOk ? 'good' : tClose && xClose ? 'close' : 'bad';
    const title = cls === 'good' ? `Spot on! They ${what}.` : cls === 'close' ? `Close! They ${what}.` : `Not quite. They ${what}.`;
    const detail = `
      <table class="cmp">
        <tr><th></th><th>You</th><th>Actual</th><th>Off by</th></tr>
        <tr><td>Time</td><td>${f2(pred.tp_n)} s</td><td>${f2(m.t)} s</td><td>${f2(dt)} s</td></tr>
        <tr><td>Position</td><td>${f2(pred.xp_n)} m</td><td>${f2(m.x)} m</td><td>${f2(dx)} m</td></tr>
      </table>`;
    return { cls, title, detail };
  }

  function mathHtml(m) {
    const A = cartById(pred.a), B = cartById(pred.b);
    const F = CV.formula(scene, A, B);
    const L = scene.cartLength;
    const term = (c) => `${f2(c.x0)} ${c.v < 0 ? '−' : '+'} ${f2(Math.abs(c.v))}t`;
    const xa = `x<sub>${A.name}</sub>`, xb = `x<sub>${B.name}</sub>`;
    let h = `<p>Each cart moves at constant velocity, so its position is <b>x = x₀ + v·t</b>.</p>
      <div class="eq">${xa} = ${term(A)}</div><div class="eq">${xb} = ${term(B)}</div>`;
    const lenTouch = F.same && L > 0;
    if (lenTouch) {
      h += `<p>On the same track they touch when their centres are one cart length apart (L = ${f2(L)} m):</p>
        <div class="eq">${xb} − ${xa} = ${F.sgn > 0 ? '' : '−'}${f2(L)}</div>`;
    } else {
      h += `<p>They ${F.same ? 'collide' : 'pass'} when they are at the same position:</p><div class="eq">${xa} = ${xb}</div>
        <div class="eq">${term(A)} = ${term(B)}</div>`;
    }
    if (F.t == null) {
      h += `<p>Their velocities give v<sub>${A.name}</sub> − v<sub>${B.name}</sub> = ${signed(A.v - B.v)} m/s, so the gap between them never closes. At constant velocity they never meet.</p>`;
    } else {
      const num = lenTouch ? `(${signed(B.x0)} − ${paren(A.x0)} ${F.sgn > 0 ? '−' : '+'} ${f2(L)})` : `(${signed(B.x0)} − ${paren(A.x0)})`;
      h += `<div class="eq">t = ${num} ÷ (${signed(A.v)} − ${paren(B.v)}) = <b>${f2(F.t)} s</b></div>`;
      if (lenTouch) {
        h += `<div class="eq">contact point = ${xa} ${F.sgn > 0 ? '+' : '−'} L/2 = ${f2(A.x0)} ${A.v < 0 ? '−' : '+'} ${f2(Math.abs(A.v))} × ${f2(F.t)} ${F.sgn > 0 ? '+' : '−'} ${f2(L / 2)} = <b>${f2(F.x)} m</b></div>`;
      } else {
        h += `<div class="eq">x = ${f2(A.x0)} ${A.v < 0 ? '−' : '+'} ${f2(Math.abs(A.v))} × ${f2(F.t)} = <b>${f2(F.x)} m</b></div>`;
      }
    }
    const differs = (m && (F.t == null || Math.abs(m.t - F.t) > 1e-6)) || (!m && F.t != null);
    if (differs) {
      h += `<p class="warn-note">In the simulation something else happened first: a cart reached the end of the track or hit another cart, so it didn't keep its starting velocity. Check <b>What happened</b> to see what changed.</p>`;
    }
    return `<div class="math">${h}</div>`;
  }

  // ---------- events list ----------
  let lastEventKey = '';
  function updateEvents() {
    const shown = sim.events.filter((e) => e.t <= st.t + 1e-9);
    const key = shown.length + ':' + sim.events.length + ':' + scene.carts.length;
    if (key === lastEventKey) return;
    lastEventKey = key;
    const name = (id) => (cartById(id) || {}).name;
    const ul = $('#eventList');
    if (!shown.length) {
      ul.innerHTML = `<li class="none">${st.t === 0 ? 'Nothing yet. Press Play.' : 'Nothing has happened yet.'}</li>`;
      return;
    }
    ul.innerHTML = shown.map((e) => {
      const [a, b] = e.ids.map(name);
      const t = `<span class="et">${f2(e.t)} s</span>`;
      if (e.type === 'collide') return `<li>${t} 💥 ${a} and ${b} collide at x = ${f2(e.x)} m</li>`;
      if (e.type === 'pass') return `<li>${t} ⇅ ${a} and ${b} pass each other at x = ${f2(e.x)} m</li>`;
      return `<li>${t} ⛔ ${a} reaches the ${e.side > 0 ? 'right' : 'left'} end and stops</li>`;
    }).join('');
  }

  // ---------- canvases ----------
  function resizeTracks() {
    const wrap = $('#trackWrap');
    dpr = window.devicePixelRatio || 1;
    TW = wrap.clientWidth;
    lay = CV.trackLayout(scene, TW);
    TH = lay.height;
    trackCanvas.width = Math.round(TW * dpr);
    trackCanvas.height = Math.round(TH * dpr);
    trackCanvas.style.width = TW + 'px';
    trackCanvas.style.height = TH + 'px';
  }
  function resizeGraph() {
    const wrap = $('#graphWrap');
    GW = wrap.clientWidth; GH = wrap.clientHeight;
    graphCanvas.width = Math.round(GW * dpr);
    graphCanvas.height = Math.round(GH * dpr);
    graphCanvas.style.width = GW + 'px';
    graphCanvas.style.height = GH + 'px';
  }
  new ResizeObserver(() => { resizeTracks(); resizeGraph(); }).observe($('.stage'));

  function draw() {
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lay = CV.drawTracks(tctx, scene, sim, st, TW, TH);
    gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    CV.drawGraph(gctx, scene, sim, st, GW, GH);
  }

  // track interaction
  let drag = null;
  function pointer(e, el) {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function hitCart(p) {
    const shapes = CV.cartShapes(scene, sim, lay, st.t);
    if (st.editable && st.t === 0) {
      for (const s of shapes.slice().reverse()) {
        if (Math.hypot(p.x - s.tip.x, p.y - s.arrowY) <= 10) return { s, part: 'vel' };
      }
    }
    for (const s of shapes.slice().reverse()) {
      const b = s.body;
      if (p.x >= b.x - 4 && p.x <= b.x + b.w + 4 && p.y >= b.y - 4 && p.y <= b.y + b.h + 10) return { s, part: 'body' };
    }
    return null;
  }

  trackCanvas.addEventListener('pointerdown', (e) => {
    const p = pointer(e, trackCanvas);
    if (st.editable && st.t > 0) setTime(0);
    const h = hitCart(p);
    if (!h) { st.selected = null; renderSetup(); return; }
    st.selected = h.s.cart.id;
    if (st.editable) {
      try { trackCanvas.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }
      drag = { part: h.part, cart: h.s.cart, off: lay.pxToX(p.x) - h.s.cart.x0 };
      st.playing = false; syncPlay();
    }
    renderSetup();
  });

  trackCanvas.addEventListener('pointermove', (e) => {
    const p = pointer(e, trackCanvas);
    if (!drag) {
      const h = hitCart(p);
      trackCanvas.style.cursor = !h ? 'default' : !st.editable ? 'default' : h.part === 'vel' ? 'ew-resize' : 'grab';
      return;
    }
    const c = drag.cart;
    if (drag.part === 'body') {
      const L = scene.cartLength;
      c.x0 = clamp(snap(lay.pxToX(p.x) - drag.off, 0.1), scene.min + L / 2, scene.max - L / 2);
      c.x0 = +c.x0.toFixed(2);
      c.track = lay.trackAt(p.y);
      trackCanvas.style.cursor = 'grabbing';
    } else {
      c.v = +clamp(snap(lay.pxToX(p.x) - c.x0, 0.1), -50, 50).toFixed(2);
    }
    sim = CV.simulate(scene);
    setTime(0);
    const refs = inputRefs[c.id];
    if (refs) { refs.x0.value = c.x0; refs.v.value = c.v; }
  });

  const endDrag = () => {
    if (!drag) return;
    drag = null;
    changed(true);
  };
  trackCanvas.addEventListener('pointerup', endDrag);
  trackCanvas.addEventListener('pointercancel', endDrag);

  trackCanvas.addEventListener('dblclick', (e) => {
    if (!st.editable || scene.carts.length >= 8) return;
    const p = pointer(e, trackCanvas);
    if (hitCart(p)) return;
    const L = scene.cartLength;
    const x = clamp(snap(lay.pxToX(p.x), 0.5), scene.min + L / 2, scene.max - L / 2);
    const c = CV.addCart(scene, { track: lay.trackAt(p.y), x0: x, v: 1 });
    st.selected = c.id;
    changed(true);
  });

  // graph interaction
  graphCanvas.addEventListener('pointermove', (e) => { st.hover = pointer(e, graphCanvas); });
  graphCanvas.addEventListener('pointerleave', () => { st.hover = null; });
  graphCanvas.addEventListener('click', (e) => {
    const p = pointer(e, graphCanvas);
    const g = CV.graphLayout(GW, GH);
    const pw = GW - g.l - g.r;
    if (p.x < g.l || p.x > g.l + pw) return;
    st.playing = false; syncPlay();
    setTime(((p.x - g.l) / pw) * CV.graphTime(sim));
  });

  // ---------- playback ----------
  function syncPlay() {
    $('#playBtn').textContent = st.playing ? '⏸ Pause' : '▶ Play';
  }
  function togglePlay() {
    if (!st.playing && st.t >= sim.tEnd - 1e-6) setTime(0);
    st.playing = !st.playing && sim.tEnd > 0;
    syncPlay();
  }
  function step(dt) {
    st.playing = false; syncPlay();
    setTime(Math.round((st.t + dt) * 100) / 100);
  }
  $('#playBtn').onclick = togglePlay;
  $('#resetBtn').onclick = () => { st.playing = false; syncPlay(); setTime(0); };
  $('#stepBack').onclick = () => step(-0.1);
  $('#stepFwd').onclick = () => step(0.1);
  $('#scrub').oninput = (e) => { st.playing = false; syncPlay(); setTime(+e.target.value); };
  $('#speed').onchange = (e) => (st.speed = +e.target.value);
  $('#fullGraph').onchange = (e) => (st.fullGraph = e.target.checked);
  document.querySelectorAll('.tab').forEach((b) => (b.onclick = () => {
    st.graph = b.dataset.graph;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
  }));
  for (const [id, key] of [['showArrows', 'showArrows'], ['showMap', 'showMap'], ['pauseMeet', 'pauseMeet']]) {
    $('#' + id).checked = st[key];
    $('#' + id).onchange = (e) => { st[key] = e.target.checked; save(); };
  }

  const presetSel = $('#presetSelect');
  PRESETS.forEach((p, i) => presetSel.append(new Option(p.name, i)));
  presetSel.onchange = () => { if (presetSel.value !== '') loadPreset(PRESETS[+presetSel.value]); presetSel.value = ''; };
  $('#helpBtn').onclick = () => $('#help').classList.remove('hidden');
  $('#help').onclick = (e) => { if (e.target.id === 'help' || e.target.dataset.close) $('#help').classList.add('hidden'); };

  window.addEventListener('keydown', (e) => {
    if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName) && e.key !== 'Escape') return;
    if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'r' || e.key === 'R') { st.playing = false; syncPlay(); setTime(0); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(0.1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-0.1); }
    else if (e.key === 'Escape') $('#help').classList.add('hidden');
  });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (st.playing) {
      let next = st.t + dt * st.speed;
      if (st.pauseMeet) {
        const stop = sim.events.find((e) => (e.type === 'collide' || e.type === 'pass') && e.t > st.t + 1e-6 && e.t <= next);
        if (stop) { next = stop.t; st.playing = false; }
      }
      if (next >= sim.tEnd) { next = sim.tEnd; st.playing = false; }
      setTime(next);
      if (!st.playing) syncPlay();
    }
    draw();
    updateEvents();
    updateResult();
    requestAnimationFrame(frame);
  }

  // ---------- start ----------
  resizeTracks();
  resizeGraph();
  if (load()) changed(true); else loadPreset(PRESETS[0]);
  requestAnimationFrame(frame);
})();
