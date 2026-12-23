// Constant Velocity Carts — UI, input, prediction and playback.
(function () {
  'use strict';
  const CV = window.CV;
  const STORE = 'cv-carts-v2';
  const $ = (s) => document.querySelector(s);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const snap = (v, step) => Math.round(v / step) * step;
  const round2 = (v) => Math.round(v * 100) / 100;
  const f2 = (v) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
  const f1 = (v) => (Math.abs(v) < 0.05 ? 0 : v).toFixed(1);
  const signed = (v) => (v < 0 ? `−${f2(-v)}` : f2(v));
  const paren = (v) => (v < 0 ? `(−${f2(-v)})` : f2(v)); // a value written after a minus sign
  const pt = (p) => `(${f2(p.x)}, ${f2(p.y)})`;

  const C30 = Math.cos(Math.PI / 6);
  const SAME_T = 0.005; // arrival times this close count as "the same moment"
  const PRESETS = [
    {
      name: 'Crossroads',
      tracks: [{ x: 2, y: 6, angle: 0, length: 16 }, { x: 10, y: 1, angle: 90, length: 10 }],
      carts: [{ tk: 0, s0: 2, v: 1.5 }, { tk: 1, s0: 1, v: 1 }],
    },
    {
      name: 'Near miss',
      tracks: [{ x: 2, y: 6, angle: 0, length: 16 }, { x: 10, y: 1, angle: 90, length: 10 }],
      carts: [{ tk: 0, s0: 2, v: 1.5 }, { tk: 1, s0: 1, v: 0.8 }],
    },
    {
      name: 'V-shaped crossing',
      tracks: [
        { x: 10 - 10 * C30, y: 2, angle: 30, length: 16 },
        { x: 10 + 10 * C30, y: 2, angle: 150, length: 16 },
      ],
      carts: [{ tk: 0, s0: 2, v: 2 }, { tk: 1, s0: 4, v: 1.5 }],
    },
    {
      name: 'Head-on, one track',
      tracks: [{ x: 2, y: 6, angle: 0, length: 16 }],
      carts: [{ tk: 0, s0: 2, v: 1.5 }, { tk: 0, s0: 10, v: -0.5 }],
    },
    {
      name: 'Catching up on a diagonal',
      tracks: [{ x: 2, y: 2, angle: 30, length: 16 }],
      carts: [{ tk: 0, s0: 1, v: 2 }, { tk: 0, s0: 7, v: 0.5 }],
    },
    {
      name: 'Parallel tracks',
      tracks: [{ x: 2, y: 4, angle: 0, length: 16 }, { x: 2, y: 8, angle: 0, length: 16 }],
      carts: [{ tk: 0, s0: 1, v: 2 }, { tk: 1, s0: 15, v: -1 }],
    },
    { name: 'Empty table', tracks: [{ x: 2, y: 6, angle: 0, length: 16 }], carts: [] },
  ];

  let scene = CV.newScene();
  let sim = null;
  const pred = { a: null, b: null, meets: true, tp: '', px: null, py: null, locked: false, showMath: false };
  const st = {
    t: 0, playing: false, speed: 1, showArrows: true, showMap: false, pauseMeet: true,
    fullGraph: false, graph: 'x', selected: null, hover: null, editable: true, prediction: pred,
    view: { cx: 10, cy: 6, k: 40 }, picking: false, hoverWorld: null,
  };

  const worldCanvas = $('#worldCanvas'), wctx = worldCanvas.getContext('2d');
  const graphCanvas = $('#graphCanvas'), gctx = graphCanvas.getContext('2d');
  let dpr = 1, WW = 0, WH = 0, GW = 0, GH = 0;
  let drawn = null; // last { cam, shapes }

  // ---------- scene ----------
  function loadPreset(p) {
    scene = CV.newScene();
    const tracks = p.tracks.map((t) => CV.addTrack(scene, t));
    for (const c of p.carts) CV.addCart(scene, { trackId: tracks[c.tk].id, s0: c.s0, v: c.v });
    pred.px = pred.py = null; pred.tp = '';
    resetPrediction();
    st.selected = null;
    changed(true);
    fit();
  }

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ scene, display: { showArrows: st.showArrows, showMap: st.showMap, pauseMeet: st.pauseMeet } }));
    } catch (_) { /* storage unavailable */ }
  }
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(STORE));
      if (!d || !d.scene || !Array.isArray(d.scene.tracks)) return false;
      scene = Object.assign(CV.newScene(), d.scene);
      Object.assign(st, d.display || {});
      return true;
    } catch (_) { return false; }
  }

  function changed(structural) {
    sim = CV.simulate(scene);
    setTime(0);
    st.playing = false;
    syncPlay();
    $('#problems').innerHTML = CV.validate(scene).map((p) => `<div>⚠ ${p}</div>`).join('');
    if (structural) { renderSetup(); renderPredict(); }
    save();
  }

  function setTime(t) {
    st.t = clamp(t, 0, sim ? sim.tEnd : 0);
    $('#clock').textContent = st.t.toFixed(2);
    const sc = $('#scrub');
    sc.max = Math.max(0.01, sim ? sim.tEnd : 0.01);
    sc.value = st.t;
  }

  const trackById = (id) => CV.trackById(scene, id);
  const cartById = (id) => scene.carts.find((c) => c.id === id);

  // ---------- setup panel ----------
  let refs = { tracks: {}, carts: {} };
  function numInput(value, step, apply, after) {
    const i = document.createElement('input');
    i.type = 'number';
    i.step = step;
    i.value = +(+value).toFixed(2);
    i.onchange = () => {
      const v = parseFloat(i.value);
      if (isNaN(v)) { i.value = +(+value).toFixed(2); return; }
      value = apply(v);
      i.value = +(+value).toFixed(2);
      changed(false);
      if (after) after();
    };
    return i;
  }
  function delBtn(title, onClick) {
    const b = document.createElement('button');
    b.className = 'del';
    b.textContent = '✕';
    b.title = title;
    b.onclick = onClick;
    return b;
  }

  function renderSetup() {
    const locked = !st.editable;
    $('#cartSize').value = String(scene.cartSize);
    $('#ends').value = scene.ends;
    for (const id of ['cartSize', 'ends', 'addTrack']) $('#' + id).disabled = locked;
    $('#addTrack').disabled = locked || scene.tracks.length >= 6;
    $('#addCart').disabled = locked || !scene.tracks.length || scene.carts.length >= 8;
    const sel = st.selected;
    refs = { tracks: {}, carts: {} };

    const tl = $('#trackList');
    tl.innerHTML = '';
    for (const tr of scene.tracks) {
      const row = document.createElement('div');
      row.className = 'track-row' + (sel && sel.type === 'track' && sel.id === tr.id ? ' selected' : '');
      const tag = document.createElement('button');
      tag.className = 'tag';
      tag.textContent = tr.name;
      tag.title = `Select track ${tr.name}`;
      tag.onclick = () => select({ type: 'track', id: tr.id });
      const x = numInput(tr.x, 0.5, (v) => (tr.x = clamp(v, -100, 100)));
      const y = numInput(tr.y, 0.5, (v) => (tr.y = clamp(v, -100, 100)));
      const a = numInput(tr.angle, 5, (v) => (tr.angle = ((((v + 180) % 360) + 360) % 360) - 180));
      const l = numInput(tr.length, 0.5, (v) => (tr.length = clamp(v, Math.max(1, scene.cartSize), 100)));
      const del = delBtn(`Remove track ${tr.name} and its carts`, () => {
        scene.tracks = scene.tracks.filter((o) => o !== tr);
        scene.carts = scene.carts.filter((c) => c.trackId !== tr.id);
        st.selected = null;
        changed(true);
      });
      for (const e of [x, y, a, l, del]) e.disabled = locked;
      row.append(tag, x, y, a, l, del);
      tl.append(row);
      refs.tracks[tr.id] = { x, y, a, l };
    }
    if (!scene.tracks.length) tl.innerHTML = '<p class="note">No tracks. Add one, or double-click the table.</p>';

    const cl = $('#cartList');
    cl.innerHTML = '';
    for (const c of scene.carts) {
      const row = document.createElement('div');
      row.className = 'cart-row' + (sel && sel.type === 'cart' && sel.id === c.id ? ' selected' : '');
      const name = document.createElement('button');
      name.className = 'swatch';
      name.style.setProperty('--c', c.color);
      name.textContent = c.name;
      name.title = `Select cart ${c.name}`;
      name.onclick = () => select({ type: 'cart', id: c.id });
      const track = document.createElement('select');
      for (const tr of scene.tracks) track.append(new Option(tr.name, tr.id));
      track.value = c.trackId;
      track.onchange = () => { c.trackId = +track.value; changed(false); renderPredict(); };
      const s0 = numInput(c.s0, 0.1, (v) => (c.s0 = clamp(v, 0, 100)), renderPredict);
      const v = numInput(c.v, 0.1, (val) => (c.v = clamp(val, -50, 50)), renderPredict);
      const del = delBtn(`Remove cart ${c.name}`, () => {
        scene.carts = scene.carts.filter((o) => o !== c);
        st.selected = null;
        changed(true);
      });
      for (const e of [track, s0, v, del]) e.disabled = locked;
      row.append(name, track, s0, v, del);
      cl.append(row);
      refs.carts[c.id] = { s0, v, track };
    }
    if (!scene.carts.length) cl.innerHTML = '<p class="note">No carts yet.</p>';
    $('#lockBadge').classList.toggle('hidden', !locked);
  }

  function syncRefs() {
    for (const tr of scene.tracks) {
      const r = refs.tracks[tr.id];
      if (r) { r.x.value = +tr.x.toFixed(2); r.y.value = +tr.y.toFixed(2); r.a.value = +tr.angle.toFixed(2); r.l.value = +tr.length.toFixed(2); }
    }
    for (const c of scene.carts) {
      const r = refs.carts[c.id];
      if (r) { r.s0.value = +c.s0.toFixed(2); r.v.value = +c.v.toFixed(2); r.track.value = c.trackId; }
    }
  }

  function select(sel) { st.selected = sel; renderSetup(); }

  $('#cartSize').onchange = (e) => { scene.cartSize = +e.target.value; changed(true); };
  $('#ends').onchange = (e) => { scene.ends = e.target.value; changed(true); };
  $('#addTrack').onclick = () => {
    const top = scene.tracks.length ? Math.max(...scene.tracks.map((t) => Math.max(t.y, CV.trackEnd(t).y))) : 4;
    const tr = CV.addTrack(scene, { x: 2, y: snap(top + 2.5, 0.5), angle: 0, length: 16 });
    st.selected = { type: 'track', id: tr.id };
    changed(true);
    fitIfNeeded();
  };
  $('#addCart').onclick = () => {
    const sel = st.selected;
    const tr = (sel && sel.type === 'track' && trackById(sel.id)) ||
      (sel && sel.type === 'cart' && cartById(sel.id) && trackById(cartById(sel.id).trackId)) || scene.tracks[0];
    const h = scene.cartSize / 2;
    const ss = scene.carts.filter((c) => c.trackId === tr.id).map((c) => c.s0).sort((a, b) => a - b);
    const pts = [h, ...ss, tr.length - h];
    let best = tr.length / 2, gap = -1;
    for (let i = 0; i + 1 < pts.length; i++) if (pts[i + 1] - pts[i] > gap) { gap = pts[i + 1] - pts[i]; best = (pts[i] + pts[i + 1]) / 2; }
    const c = CV.addCart(scene, { trackId: tr.id, s0: snap(best, 0.5), v: 1 });
    st.selected = { type: 'cart', id: c.id };
    changed(true);
  };

  // ---------- prediction ----------
  function resetPrediction() {
    pred.locked = false;
    pred.showMath = false;
    st.editable = true;
    st.picking = false;
    $('#pickHint').classList.add('hidden');
  }

  function renderPredict() {
    const body = $('#predictBody');
    body.innerHTML = '';
    const carts = CV.validCarts(scene);
    if (carts.length < 2) {
      body.innerHTML = '<p class="note">Add at least two carts to make a prediction.</p>';
      return;
    }
    if (!cartById(pred.a) || !carts.includes(cartById(pred.a))) pred.a = carts[0].id;
    if (!cartById(pred.b) || pred.b === pred.a || !carts.includes(cartById(pred.b))) pred.b = carts.find((c) => c.id !== pred.a).id;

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
      row.append(
        pick(pred.a, (v) => { pred.a = v; if (pred.b === v) pred.b = carts.find((c) => c.id !== v).id; renderPredict(); }),
        Object.assign(document.createElement('span'), { textContent: 'and' }),
        pick(pred.b, (v) => { pred.b = v; if (pred.a === v) pred.a = carts.find((c) => c.id !== v).id; renderPredict(); }));
      body.append(row);

      const radios = document.createElement('div');
      radios.className = 'radios';
      radios.innerHTML = `
        <label class="check"><input type="radio" name="meets" value="1" ${pred.meets ? 'checked' : ''}> They will collide</label>
        <label class="check"><input type="radio" name="meets" value="0" ${pred.meets ? '' : 'checked'}> They won't collide</label>`;
      radios.querySelectorAll('input').forEach((r) => (r.onchange = () => { pred.meets = r.value === '1'; st.picking = false; renderPredict(); }));
      body.append(radios);

      const btn = document.createElement('button');
      btn.className = 'primary wide';
      btn.textContent = 'Lock in prediction';
      const ready = () => !pred.meets || (pred.tp !== '' && isFinite(+pred.tp) && +pred.tp >= 0 && pred.px != null);

      if (pred.meets) {
        const l = document.createElement('label');
        l.className = 'field';
        l.textContent = 'When will they collide?';
        const wrap = document.createElement('span');
        wrap.className = 'with-unit';
        const i = document.createElement('input');
        i.type = 'number'; i.step = 'any'; i.min = '0'; i.value = pred.tp; i.placeholder = '?';
        i.oninput = () => { pred.tp = i.value; btn.disabled = !ready(); };
        wrap.append(i, Object.assign(document.createElement('span'), { textContent: 's' }));
        l.append(wrap);
        body.append(l);

        const where = document.createElement('div');
        where.className = 'field';
        where.append('Where will they collide?');
        const pinRow = document.createElement('div');
        pinRow.className = 'pin-row';
        const pinBtn = document.createElement('button');
        pinBtn.className = 'small' + (st.picking ? ' active' : '');
        pinBtn.textContent = st.picking ? 'Click the table…' : pred.px == null ? '📍 Place a pin on the table' : '📍 Move pin';
        pinBtn.onclick = () => {
          st.picking = !st.picking;
          $('#pickHint').classList.toggle('hidden', !st.picking);
          renderPredict();
        };
        pinRow.append(pinBtn);
        if (pred.px != null) pinRow.append(Object.assign(document.createElement('span'), { className: 'pin-coords', textContent: `(${f1(pred.px)}, ${f1(pred.py)}) m` }));
        where.append(pinRow);
        body.append(where);
      }
      btn.disabled = !ready();
      btn.onclick = () => {
        pred.locked = true;
        pred.tp_n = +pred.tp;
        pred.showMath = false;
        st.picking = false;
        $('#pickHint').classList.add('hidden');
        st.editable = false;
        st.selected = null;
        setTime(0);
        renderSetup();
        renderPredict();
      };
      body.append(btn);
      return;
    }

    const A = cartById(pred.a), B = cartById(pred.b);
    const summary = document.createElement('p');
    summary.className = 'summary';
    summary.innerHTML = pred.meets
      ? `Your prediction: <b>${A.name}</b> and <b>${B.name}</b> collide at <b>t = ${pred.tp_n} s</b>, at the pin <b>(${f1(pred.px)}, ${f1(pred.py)}) m</b>.`
      : `Your prediction: <b>${A.name}</b> and <b>${B.name}</b> won't collide.`;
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
      const p = CV.pointOn(ta, A.s0 + A.v * t + (sgn * D) / 2);
      return { kind: 'same', t: Math.max(0, t), p, sgn, dv };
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
    const A = cartById(pred.a), B = cartById(pred.b);
    if (!m) {
      const cl = CV.closest(sim, pred.a, pred.b);
      const miss = `<p>The closest their centres got was <b>${f2(cl.d)} m</b> apart, at t = ${f2(cl.t)} s. They would have touched at ${f2(scene.cartSize)} m.</p>`;
      return pred.meets
        ? { cls: 'bad', title: 'Not quite. They didn’t collide.', detail: miss }
        : { cls: 'good', title: 'Correct! They didn’t collide.', detail: miss };
    }
    if (!pred.meets) {
      return { cls: 'bad', title: 'Not quite. They collided.', detail: `<p>They collided at t = ${f2(m.t)} s, at ${pt(m)} m.</p>` };
    }
    const dt = Math.abs(pred.tp_n - m.t);
    const dp = Math.hypot(pred.px - m.x, pred.py - m.y);
    const F = textbook(A, B);
    const okT = (d, t) => d <= Math.max(0.1, 0.03 * t);
    let good = okT(dt, m.t) && dp <= 0.35;
    let byTextbook = false;
    if (!good && F.t != null && okT(Math.abs(pred.tp_n - F.t), F.t) && Math.hypot(pred.px - F.p.x, pred.py - F.p.y) <= 0.35) {
      good = true; byTextbook = true;
    }
    const close = dt <= Math.max(0.4, 0.1 * m.t) && dp <= 1;
    const cls = good ? 'good' : close ? 'close' : 'bad';
    const title = good ? 'Spot on! They collided.' : close ? 'Close! They collided.' : 'Not quite. They collided.';
    let detail = `
      <table class="cmp">
        <tr><th></th><th>You</th><th>Actual</th><th>Off by</th></tr>
        <tr><td>Time</td><td>${f2(pred.tp_n)} s</td><td>${f2(m.t)} s</td><td>${f2(dt)} s</td></tr>
        <tr><td>Place</td><td>(${f1(pred.px)}, ${f1(pred.py)})</td><td>(${f1(m.x)}, ${f1(m.y)})</td><td>${f2(dp)} m</td></tr>
      </table>`;
    if (byTextbook || (F.t != null && Math.abs(F.t - m.t) > 0.05)) {
      detail += `<p>Because the carts are ${f2(scene.cartSize)} m long, they touched a little before reaching the same point (${f2(m.t)} s instead of ${f2(F.t)} s).</p>`;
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
    let h = `<p>Each cart moves at constant velocity along its track, so its position along the track is <b>s = s₀ + v·t</b>.</p>`;

    if (F.kind === 'same') {
      h += `<p>Both carts are on track ${ta.name}:</p>
        <div class="eq">${sa} = ${term(A)}</div><div class="eq">${sb} = ${term(B)}</div>
        <p>They touch when their centres are one cart length apart (${f2(D)} m):</p>
        <div class="eq">${sb} − ${sa} = ${F.sgn > 0 ? '' : '−'}${f2(D)}</div>`;
      if (F.t == null) {
        h += `<p>v<sub>${A.name}</sub> − v<sub>${B.name}</sub> = ${signed(F.dv)} m/s, so the gap between them never closes. They never collide.</p>`;
      } else {
        h += `<div class="eq">t = (${signed(B.s0)} − ${paren(A.s0)} ${F.sgn > 0 ? '−' : '+'} ${f2(D)}) ÷ (${signed(A.v)} − ${paren(B.v)}) = <b>${f2(F.t)} s</b></div>
          <p>That's ${f2(A.s0 + A.v * F.t + (F.sgn * D) / 2)} m along track ${ta.name}, at <b>${pt(F.p)} m</b> on the table.</p>`;
      }
    } else if (F.kind === 'parallel') {
      h += `<p>Tracks ${ta.name} and ${tb.name} are parallel, so their paths never cross. The carts can only touch if the tracks are closer together than a cart length.</p>`;
    } else {
      const X = F.X;
      h += `<p>Tracks ${ta.name} and ${tb.name} ${X.within ? 'cross' : 'would only cross beyond their ends,'} at <b>${pt(X)} m</b>. That is ${f2(X.sA)} m along track ${ta.name} and ${f2(X.sB)} m along track ${tb.name}.</p>`;
      if (X.within) {
        const line = (c, sx, tt) => {
          if (tt == null) return `<p>Cart ${c.name} isn't moving, so it never reaches the crossing.</p>`;
          const body = `t<sub>${c.name}</sub> = (${signed(sx)} − ${paren(c.s0)}) ÷ ${paren(c.v)} = <b>${f2(tt)} s</b>`;
          return `<div class="eq">${body}</div>${tt < 0 ? `<p>That's negative: cart ${c.name} is moving away from the crossing.</p>` : ''}`;
        };
        h += `<p>Time for each cart to reach the crossing: t = (distance to go) ÷ v</p>${line(A, X.sA, F.tA)}${line(B, X.sB, F.tB)}`;
        if (F.tA != null && F.tB != null && F.tA >= 0 && F.tB >= 0) {
          const diff = Math.abs(F.tA - F.tB);
          h += diff < SAME_T
            ? `<p>They get there at the same moment, so they collide at the crossing.</p>`
            : `<p>Cart ${F.tA < F.tB ? A.name : B.name} gets there ${f2(diff)} s earlier. They only collide if the first cart is still within a cart length of the crossing when the second arrives.</p>`;
        }
      }
    }
    if (m && F.t != null && Math.abs(F.t - m.t) > 0.005) {
      h += `<p class="note-line">The carts have size, so in the simulation they touched when their centres were ${f2(D)} m apart: at <b>${f2(m.t)} s</b>, ${pt(m)} m.</p>`;
    }
    const tbFailed = (m && F.t == null && F.kind !== 'cross') || (!m && F.t != null);
    if (tbFailed) {
      h += `<p class="warn-note">In the simulation something else happened first: a cart reached the end of a track or hit another cart, so it didn't keep its starting velocity. Check <b>What happened</b> to see what changed.</p>`;
    }
    return `<div class="math">${h}</div>`;
  }

  // ---------- events list ----------
  let lastEventKey = '';
  function updateEvents() {
    const shown = sim.events.filter((e) => e.t <= st.t + 1e-9);
    const key = shown.length + ':' + sim.events.length;
    if (key === lastEventKey) return;
    lastEventKey = key;
    const name = (id) => (cartById(id) || {}).name;
    const ul = $('#eventList');
    if (!shown.length) {
      ul.innerHTML = `<li class="none">${st.t === 0 ? 'Nothing yet. Press Play.' : 'Nothing has happened yet.'}</li>`;
      return;
    }
    ul.innerHTML = shown.map((e) => {
      const t = `<span class="et">${f2(e.t)} s</span>`;
      if (e.type === 'collide') return `<li>${t} 💥 ${name(e.ids[0])} and ${name(e.ids[1])} collide at (${f1(e.x)}, ${f1(e.y)}) m</li>`;
      const tr = trackById(e.trackId);
      return `<li>${t} ⛔ ${name(e.ids[0])} reaches the ${e.side > 0 ? 'far' : '0'} end of track ${tr ? tr.name : ''} and stops</li>`;
    }).join('');
  }

  // ---------- canvases ----------
  function resize() {
    dpr = window.devicePixelRatio || 1;
    const ww = $('#worldWrap'), gw = $('#graphWrap');
    const firstFit = WW === 0;
    WW = ww.clientWidth; WH = ww.clientHeight;
    GW = gw.clientWidth; GH = gw.clientHeight;
    for (const [c, w, h] of [[worldCanvas, WW, WH], [graphCanvas, GW, GH]]) {
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      c.style.width = w + 'px'; c.style.height = h + 'px';
    }
    if (firstFit && WW > 0) fit();
  }
  new ResizeObserver(resize).observe($('.stage'));

  function fit() { if (WW > 0) st.view = CV.fitView(scene, WW, WH); }
  function fitIfNeeded() {
    const cam = CV.camera(st.view, WW, WH);
    const b = CV.sceneBounds(scene);
    const p0 = cam.toPx(b.x0, b.y1), p1 = cam.toPx(b.x1, b.y0);
    if (p0.x < 0 || p0.y < 0 || p1.x > WW || p1.y > WH) fit();
  }
  $('#fitBtn').onclick = fit;
  $('#graphToggle').onclick = () => {
    const g = document.querySelector('.graph-wrap');
    const hidden = g.classList.toggle('collapsed');
    $('#graphToggle').textContent = hidden ? 'Show graph ▴' : 'Hide graph ▾';
  };

  function draw() {
    wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawn = CV.drawWorld(wctx, scene, sim, st, WW, WH);
    gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    CV.drawGraph(gctx, scene, sim, st, GW, GH);
  }

  // ---------- table interaction ----------
  let drag = null;
  const pointer = (e, el) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function distToSeg(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  }

  function hitTest(p) {
    const cam = CV.camera(st.view, WW, WH);
    const shapes = CV.cartShapes(scene, sim, cam, st.t);
    const edit = st.editable && st.t === 0;
    if (edit) {
      for (const s of shapes.slice().reverse()) if (Math.hypot(p.x - s.tip.x, p.y - s.tip.y) <= 10) return { type: 'vel', cart: s.cart };
    }
    for (const s of shapes.slice().reverse()) {
      const dx = p.x - s.p.x, dy = p.y - s.p.y;
      const lx = dx * Math.cos(-s.ang) - dy * Math.sin(-s.ang), ly = dx * Math.sin(-s.ang) + dy * Math.cos(-s.ang);
      if (Math.abs(lx) <= s.len / 2 + 4 && Math.abs(ly) <= s.wid / 2 + 4) return { type: 'cart', cart: s.cart };
    }
    for (const tr of scene.tracks.slice().reverse()) {
      const a = cam.toPx(tr.x, tr.y), e = CV.trackEnd(tr), b = cam.toPx(e.x, e.y);
      if (edit && Math.hypot(p.x - a.x, p.y - a.y) <= 10) return { type: 'end0', track: tr };
      if (edit && Math.hypot(p.x - b.x, p.y - b.y) <= 10) return { type: 'end1', track: tr };
    }
    for (const tr of scene.tracks.slice().reverse()) {
      const a = cam.toPx(tr.x, tr.y), e = CV.trackEnd(tr), b = cam.toPx(e.x, e.y);
      if (distToSeg(p, a, b) <= 9) return { type: 'track', track: tr };
    }
    return null;
  }

  // Nearest track to a world point, and how far along it (clamped to the track).
  function projectToTrack(w, tr) {
    const u = CV.dir(tr);
    const h = scene.cartSize / 2;
    const s = clamp((w.x - tr.x) * u.x + (w.y - tr.y) * u.y, h, Math.max(h, tr.length - h));
    const p = CV.pointOn(tr, s);
    return { s, d: Math.hypot(w.x - p.x, w.y - p.y) };
  }

  worldCanvas.addEventListener('pointerdown', (e) => {
    const p = pointer(e, worldCanvas);
    const cam = CV.camera(st.view, WW, WH);
    const w = cam.toWorld(p.x, p.y);
    try { worldCanvas.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }

    if (st.picking) {
      pred.px = round2(snap(w.x, 0.1)); pred.py = round2(snap(w.y, 0.1));
      st.picking = false;
      $('#pickHint').classList.add('hidden');
      renderPredict();
      return;
    }
    if (e.button === 0 && st.editable && st.t > 0) setTime(0);
    const h = e.button === 0 ? hitTest(p) : null;
    if (!h) {
      if (st.selected) select(null);
      drag = { type: 'pan', p0: p, view0: { ...st.view } };
      worldCanvas.style.cursor = 'grabbing';
      return;
    }
    st.playing = false; syncPlay();
    if (h.cart) select({ type: 'cart', id: h.cart.id });
    else select({ type: 'track', id: h.track.id });
    if (!st.editable) return;
    if (h.type === 'cart') drag = { type: 'cart', cart: h.cart };
    else if (h.type === 'vel') drag = { type: 'vel', cart: h.cart };
    else if (h.type === 'track') drag = { type: 'track', track: h.track, w0: w, x0: h.track.x, y0: h.track.y };
    else drag = { type: h.type, track: h.track, end: CV.trackEnd(h.track), start: { x: h.track.x, y: h.track.y } };
  });

  worldCanvas.addEventListener('pointermove', (e) => {
    const p = pointer(e, worldCanvas);
    const cam = CV.camera(st.view, WW, WH);
    const w = cam.toWorld(p.x, p.y);
    if (st.picking) st.hoverWorld = { x: snap(w.x, 0.1), y: snap(w.y, 0.1) };
    if (!drag) {
      if (st.picking) { worldCanvas.style.cursor = 'crosshair'; return; }
      const h = hitTest(p);
      worldCanvas.style.cursor = !h ? 'grab' : !st.editable ? 'pointer'
        : h.type === 'vel' ? 'ew-resize' : h.type === 'end0' || h.type === 'end1' ? 'crosshair' : 'move';
      return;
    }
    if (drag.type === 'pan') {
      st.view.cx = drag.view0.cx - (p.x - drag.p0.x) / st.view.k;
      st.view.cy = drag.view0.cy + (p.y - drag.p0.y) / st.view.k;
      return;
    }
    if (drag.type === 'cart') {
      const c = drag.cart;
      let tr = trackById(c.trackId), best = projectToTrack(w, tr);
      for (const o of scene.tracks) {
        if (o === tr) continue;
        const pr = projectToTrack(w, o);
        if (pr.d * st.view.k < 14 && pr.d < best.d) { tr = o; best = pr; }
      }
      c.trackId = tr.id;
      c.s0 = round2(clamp(snap(best.s, 0.1), scene.cartSize / 2, tr.length - scene.cartSize / 2));
    } else if (drag.type === 'vel') {
      const c = drag.cart, tr = trackById(c.trackId), u = CV.dir(tr), at = CV.pointOn(tr, c.s0);
      c.v = round2(clamp(snap((w.x - at.x) * u.x + (w.y - at.y) * u.y, 0.1), -20, 20));
    } else if (drag.type === 'track') {
      drag.track.x = round2(drag.x0 + snap(w.x - drag.w0.x, 0.5));
      drag.track.y = round2(drag.y0 + snap(w.y - drag.w0.y, 0.5));
    } else {
      const tr = drag.track;
      const fixed = drag.type === 'end1' ? drag.start : drag.end;
      const vx = drag.type === 'end1' ? w.x - fixed.x : fixed.x - w.x;
      const vy = drag.type === 'end1' ? w.y - fixed.y : fixed.y - w.y;
      const angle = snap((Math.atan2(vy, vx) * 180) / Math.PI, e.shiftKey ? 1 : 5);
      const length = clamp(snap(Math.hypot(vx, vy), 0.5), Math.max(1, scene.cartSize * 2), 100);
      tr.angle = ((((angle + 180) % 360) + 360) % 360) - 180;
      tr.length = length;
      if (drag.type === 'end0') {
        const u = CV.dir(tr);
        tr.x = round2(fixed.x - u.x * length);
        tr.y = round2(fixed.y - u.y * length);
      }
      for (const c of scene.carts) if (c.trackId === tr.id) c.s0 = round2(clamp(c.s0, scene.cartSize / 2, tr.length - scene.cartSize / 2));
    }
    sim = CV.simulate(scene);
    setTime(0);
    syncRefs();
  });

  const endDrag = () => {
    if (!drag) return;
    const was = drag.type;
    drag = null;
    worldCanvas.style.cursor = 'grab';
    if (was !== 'pan') changed(true);
  };
  worldCanvas.addEventListener('pointerup', endDrag);
  worldCanvas.addEventListener('pointercancel', endDrag);
  worldCanvas.addEventListener('pointerleave', () => { st.hoverWorld = null; });

  worldCanvas.addEventListener('dblclick', (e) => {
    if (!st.editable) return;
    const p = pointer(e, worldCanvas);
    const cam = CV.camera(st.view, WW, WH);
    const w = cam.toWorld(p.x, p.y);
    const h = hitTest(p);
    if (h && h.type === 'cart') return;
    if (h && h.track) {
      if (scene.carts.length >= 8) return;
      const pr = projectToTrack(w, h.track);
      const c = CV.addCart(scene, { trackId: h.track.id, s0: round2(snap(pr.s, 0.5)), v: 1 });
      st.selected = { type: 'cart', id: c.id };
    } else {
      if (scene.tracks.length >= 6) return;
      const tr = CV.addTrack(scene, { x: snap(w.x - 4, 0.5), y: snap(w.y, 0.5), angle: 0, length: 8 });
      st.selected = { type: 'track', id: tr.id };
    }
    changed(true);
  });

  worldCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = pointer(e, worldCanvas);
    const cam = CV.camera(st.view, WW, WH);
    const w = cam.toWorld(p.x, p.y);
    const k = clamp(st.view.k * Math.exp(-e.deltaY * 0.0015), 5, 250);
    st.view = { k, cx: w.x - (p.x - WW / 2) / k, cy: w.y + (p.y - WH / 2) / k };
  }, { passive: false });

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
  function syncPlay() { $('#playBtn').textContent = st.playing ? '⏸ Pause' : '▶ Play'; }
  function togglePlay() {
    if (!st.playing && st.t >= sim.tEnd - 1e-6) setTime(0);
    st.playing = !st.playing && sim.tEnd > 0;
    syncPlay();
  }
  function step(dt) { st.playing = false; syncPlay(); setTime(Math.round((st.t + dt) * 100) / 100); }
  $('#playBtn').onclick = togglePlay;
  $('#resetBtn').onclick = () => { st.playing = false; syncPlay(); setTime(0); };
  $('#stepBack').onclick = () => step(-0.1);
  $('#stepFwd').onclick = () => step(0.1);
  $('#scrub').oninput = (e) => {
    st.playing = false; syncPlay();
    const v = +e.target.value;
    setTime(v >= sim.tEnd - 0.006 ? sim.tEnd : v); // the slider steps by 0.01 s; reach the exact end
  };
  $('#speed').onchange = (e) => (st.speed = +e.target.value);
  $('#fullGraph').onchange = (e) => (st.fullGraph = e.target.checked);
  document.querySelectorAll('.tab').forEach((b) => (b.onclick = () => {
    st.graph = b.dataset.graph;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
  }));
  for (const id of ['showArrows', 'showMap', 'pauseMeet']) {
    $('#' + id).checked = st[id];
    $('#' + id).onchange = (e) => { st[id] = e.target.checked; save(); };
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
    else if (e.key === 'Escape') {
      $('#help').classList.add('hidden');
      if (st.picking) { st.picking = false; $('#pickHint').classList.add('hidden'); renderPredict(); }
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && st.selected && st.editable) {
      e.preventDefault();
      const s = st.selected;
      if (s.type === 'cart') scene.carts = scene.carts.filter((c) => c.id !== s.id);
      else {
        scene.tracks = scene.tracks.filter((t) => t.id !== s.id);
        scene.carts = scene.carts.filter((c) => c.trackId !== s.id);
      }
      st.selected = null;
      changed(true);
    }
  });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (st.playing) {
      let next = st.t + dt * st.speed;
      if (st.pauseMeet) {
        const stop = sim.events.find((ev) => ev.type === 'collide' && ev.t > st.t + 1e-6 && ev.t <= next);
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
  resize();
  if (load()) { changed(true); fit(); } else loadPreset(PRESETS[0]);
  requestAnimationFrame(frame);
})();
