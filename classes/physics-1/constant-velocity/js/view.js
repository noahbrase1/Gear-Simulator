// Constant Velocity Carts — drawing the table (2D world) and the graphs.
(function () {
  'use strict';
  const CV = window.CV;

  // ---------- camera ----------
  // view: { cx, cy, k } — world point at the canvas centre, pixels per metre.
  CV.camera = (view, W, H) => ({
    k: view.k,
    toPx: (x, y) => ({ x: W / 2 + (x - view.cx) * view.k, y: H / 2 - (y - view.cy) * view.k }),
    toWorld: (px, py) => ({ x: view.cx + (px - W / 2) / view.k, y: view.cy - (py - H / 2) / view.k }),
  });

  CV.sceneBounds = (scene) => {
    if (!scene.tracks.length) return { x0: 0, y0: 0, x1: 20, y1: 12 };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const tr of scene.tracks) {
      const e = CV.trackEnd(tr);
      x0 = Math.min(x0, tr.x, e.x); x1 = Math.max(x1, tr.x, e.x);
      y0 = Math.min(y0, tr.y, e.y); y1 = Math.max(y1, tr.y, e.y);
    }
    // keep a sensible minimum size so a single short track isn't hugely zoomed
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const w = Math.max(x1 - x0, 8), h = Math.max(y1 - y0, 4);
    return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
  };

  CV.fitView = (scene, W, H) => {
    const b = CV.sceneBounds(scene);
    const pad = 1.1;
    const k = Math.min(W / (b.x1 - b.x0 + 2 * pad), H / (b.y1 - b.y0 + 2 * pad));
    return { cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, k: Math.max(8, k) };
  };

  // Cart drawing/hit geometry at time t.
  CV.cartShapes = (scene, sim, cam, t) => CV.validCarts(scene).map((c) => {
    const tr = CV.trackById(scene, c.trackId);
    const u = CV.dir(tr);
    const s = t === 0 ? c.s0 : CV.sAt(sim, c.id, t);
    const v = t === 0 ? c.v : CV.velAt(sim, c.id, t);
    const w = CV.pointOn(tr, s);
    const p = cam.toPx(w.x, w.y);
    const ang = Math.atan2(-u.y, u.x); // screen angle of the track
    const len = Math.max(scene.cartSize * cam.k, 30);
    const wid = Math.max(18, Math.min(30, 0.45 * cam.k));
    const tip = cam.toPx(w.x + u.x * v, w.y + u.y * v); // arrow = distance covered in 1 s
    const on = s >= -1e-6 && s <= tr.length + 1e-6;
    return { cart: c, tr, u, s, v, w, p, ang, len, wid, tip, on };
  });

  function niceStep(range, target) {
    const raw = range / Math.max(1, target);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  }
  CV.niceStep = niceStep;

  const fmt = (v, d = 2) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(d);
  const fmtSigned = (v) => (v > 0.049 ? '+' : v < -0.049 ? '−' : '') + Math.abs(v).toFixed(1);

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
  }

  function arrow(ctx, x0, y0, x1, y1, color, width) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 2) return;
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
    const head = Math.min(11, len * 0.6);
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - ux * head * 0.7, y1 - uy * head * 0.7); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - ux * head - uy * head * 0.5, y1 - uy * head + ux * head * 0.5);
    ctx.lineTo(x1 - ux * head + uy * head * 0.5, y1 - uy * head - ux * head * 0.5);
    ctx.closePath(); ctx.fill();
  }

  function burst(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rr = i % 2 ? r * 0.45 : r;
      i ? ctx.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a)) : ctx.moveTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
    }
    ctx.closePath();
    ctx.fill();
  }

  function label(ctx, text, x, y, color, opts = {}) {
    ctx.font = opts.font || '600 11.5px system-ui, sans-serif';
    ctx.textAlign = opts.align || 'center';
    ctx.textBaseline = opts.baseline || 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(17,20,25,0.9)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color || '#e6e9ee';
    ctx.fillText(text, x, y);
  }

  function pin(ctx, x, y, color, text) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = '#14171c';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x - 9, y - 12, x - 9, y - 24, x, y - 24);
    ctx.bezierCurveTo(x + 9, y - 24, x + 9, y - 12, x, y);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#14171c';
    ctx.beginPath(); ctx.arc(x, y - 16, 3, 0, Math.PI * 2); ctx.fill();
    if (text) label(ctx, text, x + 12, y - 18, color, { align: 'left' });
    ctx.restore();
  }

  CV.drawWorld = (ctx, scene, sim, st, W, H) => {
    const cam = CV.camera(st.view, W, H);
    const k = cam.k;
    const t = st.t;
    ctx.fillStyle = '#14171c';
    ctx.fillRect(0, 0, W, H);

    // grid
    const tl = cam.toWorld(0, 0), br = cam.toWorld(W, H);
    const minor = k > 30 ? 1 : k > 12 ? 2 : 5;
    const major = minor * 5;
    ctx.lineWidth = 1;
    for (const [step, color] of [[minor, 'rgba(255,255,255,0.04)'], [major, 'rgba(255,255,255,0.09)']]) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      for (let x = Math.ceil(tl.x / step) * step; x <= br.x; x += step) { const p = cam.toPx(x, 0); ctx.moveTo(p.x, 0); ctx.lineTo(p.x, H); }
      for (let y = Math.ceil(br.y / step) * step; y <= tl.y; y += step) { const p = cam.toPx(0, y); ctx.moveTo(0, p.y); ctx.lineTo(W, p.y); }
      ctx.stroke();
    }
    ctx.fillStyle = '#6f7888';
    ctx.font = '10.5px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    for (let x = Math.ceil(tl.x / major) * major; x <= br.x; x += major) ctx.fillText(`${x} m`, cam.toPx(x, 0).x, H - 4);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (let y = Math.ceil(br.y / major) * major; y <= tl.y; y += major) if (y !== 0) ctx.fillText(`${y} m`, 4, cam.toPx(0, y).y);

    // tracks
    const sel = st.selected;
    for (const tr of scene.tracks) {
      const a = cam.toPx(tr.x, tr.y), e = CV.trackEnd(tr), b = cam.toPx(e.x, e.y);
      const u = CV.dir(tr);
      const nx = -u.y, ny = -u.x; // screen normal, on the left of the direction of travel
      const isSel = sel && sel.type === 'track' && sel.id === tr.id;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = isSel ? '#59657a' : '#353c48';
      ctx.lineWidth = 12;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = isSel ? '#8793a8' : '#4c5565';
      ctx.lineWidth = 1.5;
      for (const off of [-4, 4]) {
        ctx.beginPath();
        ctx.moveTo(a.x + nx * off, a.y + ny * off); ctx.lineTo(b.x + nx * off, b.y + ny * off);
        ctx.stroke();
      }
      // distance ticks along the track (its own position axis, 0 at the start)
      const tick = k > 40 ? 0.5 : k > 18 ? 1 : 2;
      const lab = tick * (k * tick > 30 ? 2 : 4);
      ctx.strokeStyle = '#6a7486';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let s = 0; s <= tr.length + 1e-9; s += tick) {
        const p = CV.pointOn(tr, s), q = cam.toPx(p.x, p.y);
        const big = Math.abs(s / lab - Math.round(s / lab)) < 1e-6;
        const r = big ? 11 : 8;
        ctx.moveTo(q.x - nx * 6, q.y - ny * 6); ctx.lineTo(q.x - nx * r, q.y - ny * r);
      }
      ctx.stroke();
      for (let s = 0; s <= tr.length + 1e-9; s += lab) {
        const p = CV.pointOn(tr, s), q = cam.toPx(p.x, p.y);
        label(ctx, `${+s.toFixed(1)}`, q.x - nx * 20, q.y - ny * 20, '#8a93a3', { font: '10.5px system-ui, sans-serif' });
      }
      if (scene.ends === 'stop') {
        ctx.strokeStyle = '#7a8496';
        ctx.lineWidth = 4;
        for (const q of [a, b]) { ctx.beginPath(); ctx.moveTo(q.x + nx * 10, q.y + ny * 10); ctx.lineTo(q.x - nx * 10, q.y - ny * 10); ctx.stroke(); }
      }
      // name tag just before the start
      const tagX = a.x - u.x * 22, tagY = a.y + u.y * 22;
      ctx.fillStyle = isSel ? '#e0b04f' : '#2a303a';
      ctx.beginPath(); ctx.arc(tagX, tagY, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = isSel ? '#1a1406' : '#c3c9d3';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(tr.name, tagX, tagY + 0.5);
      // end handles (edit mode)
      if (st.editable && t === 0) {
        for (const q of [a, b]) {
          ctx.beginPath(); ctx.arc(q.x, q.y, 6, 0, Math.PI * 2);
          ctx.fillStyle = '#14171c'; ctx.fill();
          ctx.strokeStyle = isSel ? '#e0b04f' : '#8a93a3'; ctx.lineWidth = 2; ctx.stroke();
        }
      }
    }

    // crossings
    for (let i = 0; i < scene.tracks.length; i++) {
      for (let j = i + 1; j < scene.tracks.length; j++) {
        const x = CV.crossing(scene.tracks[i], scene.tracks[j]);
        if (!x || !x.within) continue;
        const q = cam.toPx(x.x, x.y);
        ctx.strokeStyle = 'rgba(255,214,102,0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.arc(q.x, q.y, 11, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    const shapes = CV.cartShapes(scene, sim, cam, t);

    // start ghosts and motion map
    for (const s of shapes) {
      const c = s.cart;
      if (t > 0) {
        const w0 = CV.pointOn(s.tr, c.s0), g = cam.toPx(w0.x, w0.y);
        ctx.save();
        ctx.translate(g.x, g.y); ctx.rotate(s.ang);
        ctx.setLineDash([3, 3]); ctx.strokeStyle = c.color; ctx.globalAlpha = 0.5; ctx.lineWidth = 1.2;
        roundRect(ctx, -s.len / 2, -s.wid / 2, s.len, s.wid, 5); ctx.stroke();
        ctx.restore();
      }
      if (st.showMap) {
        ctx.fillStyle = c.color;
        const nx = -s.u.y, ny = -s.u.x;
        for (let n = 0; n <= Math.floor(t + 1e-9); n++) {
          if (!CV.onTrackAt(sim, c.id, n)) continue;
          const w = CV.posAt(sim, c.id, n), q = cam.toPx(w.x, w.y);
          ctx.beginPath(); ctx.arc(q.x - nx * 30, q.y - ny * 30, 3.5, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // carts
    for (const s of shapes) {
      const c = s.cart;
      const isSel = sel && sel.type === 'cart' && sel.id === c.id;
      ctx.save();
      if (!s.on) ctx.globalAlpha = 0.25;
      ctx.translate(s.p.x, s.p.y);
      ctx.rotate(s.ang);
      ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
      roundRect(ctx, -s.len / 2, -s.wid / 2, s.len, s.wid, 5);
      ctx.fillStyle = c.color; ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = isSel ? 2.5 : 1; ctx.strokeStyle = isSel ? '#fff' : 'rgba(0,0,0,0.45)'; ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      for (const wx of [-s.len * 0.3, s.len * 0.3]) for (const wy of [-s.wid / 2 - 2, s.wid / 2 - 1]) ctx.fillRect(wx - 4, wy, 8, 3);
      ctx.restore();
      ctx.save();
      if (!s.on) ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#14171c';
      ctx.font = `bold ${Math.round(Math.min(16, s.wid * 0.62))}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(c.name, s.p.x, s.p.y + 0.5);
      ctx.restore();
    }

    // velocity arrows on top
    for (const s of shapes) {
      if (!s.on) continue;
      const moving = Math.abs(s.v) > 1e-6;
      if (st.showArrows && (moving || t === 0)) {
        if (moving) arrow(ctx, s.p.x, s.p.y, s.tip.x, s.tip.y, '#ffffff', 2.5);
        const nx = -s.u.y, ny = -s.u.x;
        const mx = (s.p.x + s.tip.x) / 2, my = (s.p.y + s.tip.y) / 2;
        label(ctx, `${fmtSigned(s.v)} m/s`, mx + nx * (s.wid / 2 + 14), my + ny * (s.wid / 2 + 14), s.cart.color);
      }
      if (st.editable && t === 0) {
        ctx.beginPath(); ctx.arc(s.tip.x, s.tip.y, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = '#14171c'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = s.cart.color; ctx.stroke();
      }
    }

    // collisions so far
    for (const e of sim.events) {
      if (e.t > t + 1e-9) break;
      if (e.type !== 'collide') continue;
      const q = cam.toPx(e.x, e.y);
      burst(ctx, q.x, q.y, 15, 'rgba(255,214,102,0.92)');
    }

    // prediction pin
    const p = st.prediction;
    if (p && p.meets && p.px != null) {
      const q = cam.toPx(p.px, p.py);
      pin(ctx, q.x, q.y, '#ff7ad9', p.locked ? 'your prediction' : `(${fmt(p.px, 1)}, ${fmt(p.py, 1)})`);
    }
    if (st.picking && st.hoverWorld) {
      const q = cam.toPx(st.hoverWorld.x, st.hoverWorld.y);
      ctx.globalAlpha = 0.6;
      pin(ctx, q.x, q.y, '#ff7ad9', `(${fmt(st.hoverWorld.x, 1)}, ${fmt(st.hoverWorld.y, 1)})`);
      ctx.globalAlpha = 1;
    }
    return { cam, shapes };
  };

  // ---------- graphs ----------
  CV.graphTime = (sim) => {
    const T = Math.min(Math.max(sim.tEnd * 1.08, 5), CV.TMAX);
    const step = niceStep(T, 8);
    return Math.ceil(T / step) * step;
  };
  CV.graphLayout = (W, H) => ({ l: 58, r: 18, t: 14, b: 38, W, H });

  CV.drawGraph = (ctx, scene, sim, st, W, H) => {
    ctx.clearRect(0, 0, W, H);
    const g = CV.graphLayout(W, H);
    const pw = W - g.l - g.r, ph = H - g.t - g.b;
    if (pw < 50 || ph < 40) return;
    const T = CV.graphTime(sim);
    const carts = CV.validCarts(scene);
    const isX = st.graph === 'x';
    let y0, y1;
    if (isX) {
      y0 = 0;
      y1 = Math.max(1, ...carts.map((c) => CV.trackById(scene, c.trackId).length));
      if (scene.ends === 'off') { y0 = -2; y1 += 2; }
    } else {
      const vm = Math.max(1, ...carts.map((c) => Math.abs(c.v)));
      const s = niceStep(vm, 3);
      y1 = Math.ceil((vm * 1.15) / s) * s; y0 = -y1;
    }
    const tx = (t) => g.l + (t / T) * pw;
    const ty = (y) => g.t + ph - ((y - y0) / (y1 - y0)) * ph;

    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#9aa3b2';
    ctx.font = '11px system-ui, sans-serif';
    const ts = niceStep(T, Math.max(4, Math.floor(pw / 70)));
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.beginPath();
    for (let t = 0; t <= T + 1e-9; t += ts) {
      ctx.moveTo(tx(t), g.t); ctx.lineTo(tx(t), g.t + ph);
      ctx.fillText(`${+t.toFixed(2)}`, tx(t), g.t + ph + 6);
    }
    const ys = niceStep(y1 - y0, Math.max(3, Math.floor(ph / 36)));
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let y = Math.ceil(y0 / ys) * ys; y <= y1 + 1e-9; y += ys) {
      ctx.moveTo(g.l, ty(y)); ctx.lineTo(g.l + pw, ty(y));
      ctx.fillText(`${+y.toFixed(2)}`, g.l - 6, ty(y));
    }
    ctx.stroke();
    ctx.strokeStyle = '#4a5363';
    ctx.beginPath();
    ctx.moveTo(g.l, g.t); ctx.lineTo(g.l, g.t + ph); ctx.lineTo(g.l + pw, g.t + ph);
    if (y0 < 0) { ctx.moveTo(g.l, ty(0)); ctx.lineTo(g.l + pw, ty(0)); }
    ctx.stroke();
    ctx.fillStyle = '#c3c9d3';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('time (s)', g.l + pw / 2, H - 2);
    ctx.save();
    ctx.translate(14, g.t + ph / 2); ctx.rotate(-Math.PI / 2); ctx.textBaseline = 'middle';
    ctx.fillText(isX ? 'position along track (m)' : 'velocity (m/s)', 0, 0);
    ctx.restore();

    const tShow = st.fullGraph ? T : Math.min(st.t, T);
    ctx.save();
    ctx.beginPath(); ctx.rect(g.l, g.t - 2, pw + 2, ph + 4); ctx.clip();
    for (const c of carts) {
      const segs = sim.segs.get(c.id);
      ctx.strokeStyle = c.color; ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (s.t > tShow + 1e-9) break;
        const te = Math.min(i + 1 < segs.length ? segs[i + 1].t : T, tShow);
        const ya = isX ? s.s : s.v, yb = isX ? s.s + s.v * (te - s.t) : s.v;
        if (i) ctx.lineTo(tx(s.t), ty(ya)); else ctx.moveTo(tx(s.t), ty(ya));
        ctx.lineTo(tx(te), ty(yb));
      }
      ctx.stroke();
    }
    for (const e of sim.events) {
      if (e.t > tShow + 1e-9) break;
      if (e.type !== 'collide') continue;
      ctx.strokeStyle = 'rgba(255,214,102,0.7)'; ctx.setLineDash([3, 4]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(tx(e.t), g.t); ctx.lineTo(tx(e.t), g.t + ph); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    if (st.t > 0 && st.t <= T) {
      ctx.strokeStyle = 'rgba(230,233,238,0.5)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(tx(st.t), g.t); ctx.lineTo(tx(st.t), g.t + ph); ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    let lx = g.l + pw - 8;
    ctx.textAlign = 'right';
    for (const c of carts.slice().reverse()) {
      const w = ctx.measureText(c.name).width;
      ctx.fillStyle = '#e6e9ee'; ctx.fillText(c.name, lx, g.t + 12);
      ctx.fillStyle = c.color; ctx.fillRect(lx - w - 20, g.t + 10, 14, 4);
      lx -= w + 32;
    }

    if (st.hover && st.hover.x >= g.l && st.hover.x <= g.l + pw) {
      const t = ((st.hover.x - g.l) / pw) * T;
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.moveTo(tx(t), g.t); ctx.lineTo(tx(t), g.t + ph); ctx.stroke();
      const lines = [`t = ${fmt(t)} s`];
      if (t <= tShow + 1e-9) {
        for (const c of carts) {
          const val = isX ? CV.sAt(sim, c.id, t) : CV.velAt(sim, c.id, t);
          lines.push([c, `${c.name}: ${fmt(val)} ${isX ? 'm' : 'm/s'}`]);
        }
      }
      ctx.font = '12px system-ui, sans-serif';
      const bw = Math.max(...lines.map((l) => ctx.measureText(typeof l === 'string' ? l : l[1]).width)) + 20;
      const bh = lines.length * 17 + 8;
      let bx = tx(t) + 10;
      if (bx + bw > W - 4) bx = tx(t) - bw - 10;
      const by = g.t + 24;
      ctx.fillStyle = 'rgba(20,23,28,0.94)'; ctx.strokeStyle = '#2c313b';
      roundRect(ctx, bx, by, bw, bh, 6); ctx.fill(); ctx.stroke();
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      lines.forEach((l, i) => {
        const yy = by + 13 + i * 17;
        if (typeof l === 'string') { ctx.fillStyle = '#e6e9ee'; ctx.fillText(l, bx + 10, yy); } else {
          ctx.fillStyle = l[0].color; ctx.fillRect(bx + 10, yy - 2, 8, 4);
          ctx.fillStyle = '#e6e9ee'; ctx.fillText(l[1], bx + 22, yy);
        }
      });
    }
  };
})();
