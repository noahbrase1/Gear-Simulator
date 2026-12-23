// Constant Velocity Carts — drawing the lab bench, carts, tools and the graph.
(function () {
  'use strict';
  const CV = window.CV;
  const TAU = Math.PI * 2;

  // ---------- camera ----------
  // view: { cx, cy, k } — world point at the canvas centre, pixels per metre.
  CV.camera = (view, W, H) => ({
    k: view.k,
    toPx: (x, y) => ({ x: W / 2 + (x - view.cx) * view.k, y: H / 2 - (y - view.cy) * view.k }),
    toWorld: (px, py) => ({ x: view.cx + (px - W / 2) / view.k, y: view.cy - (py - H / 2) / view.k }),
  });

  CV.sceneBounds = (scene) => {
    if (!scene.tracks.length) return { x0: 0, y0: 0, x1: 10, y1: 6 };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const tr of scene.tracks) {
      const e = CV.trackEnd(tr);
      x0 = Math.min(x0, tr.x, e.x); x1 = Math.max(x1, tr.x, e.x);
      y0 = Math.min(y0, tr.y, e.y); y1 = Math.max(y1, tr.y, e.y);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const w = Math.max(x1 - x0, 6), h = Math.max(y1 - y0, 3);
    return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
  };

  // Fit the scene into the canvas, leaving room for the floating toolbar and play bar.
  CV.fitView = (scene, W, H, inset = { l: 96, r: 24, t: 24, b: 96 }) => {
    const b = CV.sceneBounds(scene);
    const pad = 0.6;
    const aw = Math.max(100, W - inset.l - inset.r), ah = Math.max(100, H - inset.t - inset.b);
    const k = Math.max(10, Math.min(aw / (b.x1 - b.x0 + 2 * pad), ah / (b.y1 - b.y0 + 2 * pad), 140));
    const mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2;
    // centre of the free area, in pixels, relative to the canvas centre
    const ox = (inset.l - inset.r) / 2, oy = (inset.t - inset.b) / 2;
    return { k, cx: mx - ox / k, cy: my + oy / k };
  };

  CV.trackWidth = (k) => Math.max(16, Math.min(34, 0.34 * k));

  // Cart drawing/hit geometry at time t.
  CV.cartShapes = (scene, sim, cam, t) => CV.validCarts(scene).map((c) => {
    const tr = CV.trackById(scene, c.trackId);
    const u = CV.dir(tr);
    const s = t === 0 ? c.s0 : CV.sAt(sim, c.id, t);
    const v = t === 0 ? c.v : CV.velAt(sim, c.id, t);
    return shapeAt(scene, cam, c, tr, u, s, v);
  });

  function shapeAt(scene, cam, c, tr, u, s, v) {
    const w = CV.pointOn(tr, s);
    const p = cam.toPx(w.x, w.y);
    const ang = Math.atan2(-u.y, u.x);
    const len = Math.max(scene.cartSize * cam.k, 24);
    const wid = Math.max(CV.trackWidth(cam.k) + 10, len * 0.62);
    const tip = cam.toPx(w.x + u.x * v, w.y + u.y * v); // arrow = distance covered in 1 s
    const on = s >= -1e-6 && s <= tr.length + 1e-6;
    return { cart: c, tr, u, s, v, w, p, ang, len, wid, tip, on };
  }

  CV.gateGeom = (scene, gate, cam) => {
    const tr = CV.trackById(scene, gate.trackId);
    if (!tr) return null;
    const w = CV.pointOn(tr, gate.s);
    const u = CV.dir(tr);
    return { tr, p: cam.toPx(w.x, w.y), ang: Math.atan2(-u.y, u.x), tw: CV.trackWidth(cam.k) };
  };

  // ---------- helpers ----------
  const fmt = (v, d = 2) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(d);
  const fmtSigned = (v) => { const a = Math.abs(v) < 0.005 ? 0 : Math.abs(v); return (v < -0.005 ? '−' : '') + (Math.abs(a * 10 - Math.round(a * 10)) < 1e-6 ? a.toFixed(1) : a.toFixed(2)); };
  const FONT = 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif';

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
  }

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const f = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
    return `rgb(${f(r)},${f(g)},${f(b)})`;
  }

  function bubble(ctx, text, x, y, color, opts = {}) {
    ctx.font = opts.font || `800 12px ${FONT}`;
    const w = ctx.measureText(text).width + 14, h = 20;
    ctx.save();
    ctx.shadowColor = 'rgba(60,35,10,0.25)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
    rr(ctx, x - w / 2, y - h / 2, w, h, 10);
    ctx.fillStyle = opts.bg || '#ffffff'; ctx.fill();
    ctx.restore();
    ctx.fillStyle = color;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
  }

  // ---------- bench ----------
  let woodPattern = null;
  function wood(ctx) {
    if (woodPattern) return woodPattern;
    const c = document.createElement('canvas');
    c.width = 640; c.height = 320;
    const g = c.getContext('2d');
    g.fillStyle = '#d6a468';
    g.fillRect(0, 0, c.width, c.height);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 260; i++) {
      const y = rnd() * c.height;
      g.strokeStyle = rnd() < 0.5 ? `rgba(150,95,45,${0.05 + rnd() * 0.12})` : `rgba(240,200,145,${0.06 + rnd() * 0.12})`;
      g.lineWidth = 0.6 + rnd() * 2.2;
      g.beginPath();
      g.moveTo(0, y);
      const amp = rnd() * 4, f = 0.004 + rnd() * 0.01, ph = rnd() * 6;
      for (let x = 0; x <= c.width; x += 16) g.lineTo(x, y + Math.sin(x * f + ph) * amp);
      g.stroke();
    }
    // plank seams
    g.strokeStyle = 'rgba(110,65,25,0.35)';
    g.lineWidth = 2;
    for (const y of [0, 160]) { g.beginPath(); g.moveTo(0, y + 1); g.lineTo(c.width, y + 1); g.stroke(); }
    woodPattern = ctx.createPattern(c, 'repeat');
    return woodPattern;
  }

  function drawBench(ctx, cam, W, H) {
    const pat = wood(ctx);
    const o = cam.toPx(0, 0);
    if (pat.setTransform && window.DOMMatrix) pat.setTransform(new DOMMatrix().translateSelf(o.x, o.y));
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, W, H);
    // faint 1 m tiles
    const tl = cam.toWorld(0, 0), br = cam.toWorld(W, H);
    const step = cam.k > 25 ? 1 : 5;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(90,50,15,0.13)';
    ctx.beginPath();
    for (let x = Math.ceil(tl.x / step) * step; x <= br.x; x += step) { const p = cam.toPx(x, 0); ctx.moveTo(Math.round(p.x) + 0.5, 0); ctx.lineTo(Math.round(p.x) + 0.5, H); }
    for (let y = Math.ceil(br.y / step) * step; y <= tl.y; y += step) { const p = cam.toPx(0, y); ctx.moveTo(0, Math.round(p.y) + 0.5); ctx.lineTo(W, Math.round(p.y) + 0.5); }
    ctx.stroke();
    // vignette
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(60,30,5,0.28)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  // ---------- track ----------
  function drawTrack(ctx, scene, tr, cam, opts) {
    const k = cam.k;
    const a = cam.toPx(tr.x, tr.y);
    const u = CV.dir(tr);
    const ang = Math.atan2(-u.y, u.x);
    const L = tr.length * k;
    const tw = CV.trackWidth(k);
    ctx.save();
    if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
    ctx.translate(a.x, a.y);
    ctx.rotate(ang);
    // shadow + body
    ctx.save();
    ctx.shadowColor = 'rgba(50,25,5,0.4)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
    rr(ctx, 0, -tw / 2, L, tw, 3);
    const g = ctx.createLinearGradient(0, -tw / 2, 0, tw / 2);
    g.addColorStop(0, '#f1f4f7'); g.addColorStop(0.45, '#c3cad2'); g.addColorStop(0.55, '#b4bcc6'); g.addColorStop(1, '#e2e7ec');
    ctx.fillStyle = g; ctx.fill();
    ctx.restore();
    if (opts.selected) { ctx.lineWidth = 3; ctx.strokeStyle = '#2f7de1'; rr(ctx, -2, -tw / 2 - 2, L + 4, tw + 4, 4); ctx.stroke(); }
    // grooves
    ctx.strokeStyle = 'rgba(90,100,112,0.55)';
    ctx.lineWidth = 1;
    for (const y of [-tw * 0.12, tw * 0.22]) { ctx.beginPath(); ctx.moveTo(2, y); ctx.lineTo(L - 2, y); ctx.stroke(); }
    // measuring tape along the top edge
    const th = Math.max(5, tw * 0.3);
    ctx.fillStyle = '#f7d54a';
    ctx.fillRect(0, -tw / 2, L, th);
    ctx.strokeStyle = '#3a2f12';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const fine = k * 0.1 >= 5 ? 0.1 : k * 0.5 >= 5 ? 0.5 : 1;
    for (let s = 0; s <= tr.length + 1e-9; s += fine) {
      const x = s * k;
      const whole = Math.abs(s - Math.round(s)) < 1e-6;
      const half = Math.abs(s * 2 - Math.round(s * 2)) < 1e-6;
      const hgt = whole ? th : half ? th * 0.65 : th * 0.38;
      ctx.moveTo(x, -tw / 2); ctx.lineTo(x, -tw / 2 + hgt);
    }
    ctx.stroke();
    // end stops
    if (scene.ends === 'stop') {
      ctx.fillStyle = '#3d4452';
      rr(ctx, -6, -tw / 2 - 4, 8, tw + 8, 3); ctx.fill();
      rr(ctx, L - 2, -tw / 2 - 4, 8, tw + 8, 3); ctx.fill();
    }
    ctx.restore();

    // numbers (upright), just outside the tape edge
    ctx.save();
    if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
    const nx = -u.y, ny = -u.x; // screen normal toward the tape side
    const every = k >= 45 ? 1 : k >= 22 ? 2 : 5;
    ctx.font = `700 11px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let s = 0; s <= tr.length + 1e-9; s += every) {
      const q = CV.pointOn(tr, s), p = cam.toPx(q.x, q.y);
      const ox = p.x + nx * (tw / 2 + 10), oy = p.y + ny * (tw / 2 + 10);
      ctx.fillStyle = 'rgba(70,40,10,0.85)';
      ctx.fillText(`${s}`, ox, oy);
    }
    // track number badge before the start
    const bx = a.x - u.x * (tw / 2 + 16), by = a.y + u.y * (tw / 2 + 16);
    ctx.shadowColor = 'rgba(50,25,5,0.35)'; ctx.shadowBlur = 4;
    ctx.beginPath(); ctx.arc(bx, by, 11, 0, TAU);
    ctx.fillStyle = opts.selected ? '#2f7de1' : '#ffffff'; ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = opts.selected ? '#ffffff' : '#3d4452';
    ctx.font = `800 12px ${FONT}`;
    ctx.fillText(tr.name, bx, by + 0.5);
    // edit handles
    if (opts.handles) {
      const e = cam.toPx(CV.trackEnd(tr).x, CV.trackEnd(tr).y);
      for (const q of [a, e]) {
        ctx.beginPath(); ctx.arc(q.x, q.y, 7, 0, TAU);
        ctx.fillStyle = '#fff'; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = '#2f7de1'; ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ---------- cart ----------
  function drawCart(ctx, s, opts = {}) {
    const c = s.cart, L = s.len, Wd = s.wid;
    ctx.save();
    ctx.globalAlpha = opts.alpha != null ? opts.alpha : s.on ? 1 : 0.3;
    ctx.translate(s.p.x, s.p.y);
    ctx.rotate(s.ang);
    // wheels
    ctx.fillStyle = '#1d1f24';
    const ww = L * 0.22, wh = Math.max(4, Wd * 0.2);
    for (const x of [-L * 0.3, L * 0.3]) for (const y of [-Wd / 2 - wh * 0.45, Wd / 2 - wh * 0.55]) { rr(ctx, x - ww / 2, y, ww, wh, 2); ctx.fill(); }
    // plunger (front, +s direction)
    ctx.fillStyle = '#c9ced6';
    ctx.fillRect(L / 2 - 2, -Wd * 0.07, L * 0.12, Wd * 0.14);
    ctx.fillStyle = '#9aa1ab';
    rr(ctx, L / 2 + L * 0.1 - 1, -Wd * 0.2, Math.max(3, L * 0.05), Wd * 0.4, 2); ctx.fill();
    // body
    if (!opts.ghost) { ctx.shadowColor = 'rgba(40,20,5,0.45)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3; }
    rr(ctx, -L / 2, -Wd / 2, L, Wd, Math.min(8, Wd * 0.28));
    const g = ctx.createLinearGradient(0, -Wd / 2, 0, Wd / 2);
    g.addColorStop(0, shade(c.color, 0.25)); g.addColorStop(1, shade(c.color, -0.12));
    ctx.fillStyle = g; ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 1; ctx.strokeStyle = shade(c.color, -0.35); ctx.stroke();
    // rear bumper
    ctx.fillStyle = 'rgba(30,30,35,0.55)';
    rr(ctx, -L / 2, -Wd / 2 + 2, Math.max(3, L * 0.06), Wd - 4, 2); ctx.fill();
    // top tray
    rr(ctx, -L * 0.36, -Wd * 0.3, L * 0.68, Wd * 0.6, Math.min(5, Wd * 0.18));
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fill();
    if (opts.selected) {
      ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff';
      rr(ctx, -L / 2 - 3, -Wd / 2 - 3, L + 6, Wd + 6, 9); ctx.stroke();
    }
    ctx.restore();
    if (!opts.ghost) {
      ctx.save();
      ctx.globalAlpha = s.on ? 1 : 0.3;
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(Math.max(11, Math.min(18, Wd * 0.5)))}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(c.name, s.p.x, s.p.y + 1);
      ctx.restore();
    }
  }

  function drawArrow(ctx, x0, y0, x1, y1, color) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 4) return;
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
    const head = Math.min(14, len * 0.55);
    const path = () => {
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - ux * head * 0.8, y1 - uy * head * 0.8);
    };
    const tri = () => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - ux * head - uy * head * 0.6, y1 - uy * head + ux * head * 0.6);
      ctx.lineTo(x1 - ux * head + uy * head * 0.6, y1 - uy * head - ux * head * 0.6);
      ctx.closePath();
    };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 9; path(); ctx.stroke();
    ctx.lineWidth = 4; tri(); ctx.stroke(); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 5; path(); ctx.stroke();
    ctx.fillStyle = color; tri(); ctx.fill();
  }

  function burst(ctx, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(0.2);
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const rad = i % 2 ? r * 0.55 : r * (0.9 + 0.2 * ((i * 7) % 3) / 2);
      i ? ctx.lineTo(rad * Math.cos(a), rad * Math.sin(a)) : ctx.moveTo(rad * Math.cos(a), rad * Math.sin(a));
    }
    ctx.closePath();
    ctx.fillStyle = '#ffd93b'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#f06423'; ctx.stroke();
    ctx.rotate(-0.25);
    ctx.fillStyle = '#e8312b';
    ctx.font = `900 ${Math.round(r * 0.5)}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('POW!', 0, 1);
    ctx.restore();
  }

  function pin(ctx, x, y, text) {
    const color = '#ec4899';
    ctx.save();
    ctx.shadowColor = 'rgba(40,20,5,0.35)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x - 10, y - 13, x - 10, y - 27, x, y - 27);
    ctx.bezierCurveTo(x + 10, y - 27, x + 10, y - 13, x, y);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y - 18, 3.5, 0, TAU); ctx.fill();
    if (text) bubble(ctx, text, x, y - 40, color);
    ctx.restore();
  }

  // ---------- photogate ----------
  function drawGate(ctx, scene, sim, gate, cam, t, opts) {
    const g = CV.gateGeom(scene, gate, cam);
    if (!g) return;
    const { p, ang, tw } = g;
    // is a cart blocking the beam right now?
    let blocked = false;
    for (const c of CV.validCarts(scene)) {
      if (c.trackId !== gate.trackId) continue;
      const s = t === 0 ? c.s0 : CV.sAt(sim, c.id, t);
      if (Math.abs(s - gate.s) <= scene.cartSize / 2) blocked = true;
    }
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ang);
    const post = { w: 12, h: 12 };
    const off = tw / 2 + 5;
    // beam
    ctx.strokeStyle = blocked ? '#ff2d2d' : 'rgba(255,60,60,0.75)';
    ctx.lineWidth = blocked ? 3 : 1.5;
    ctx.setLineDash(blocked ? [] : [3, 3]);
    ctx.beginPath(); ctx.moveTo(0, -off); ctx.lineTo(0, off); ctx.stroke();
    ctx.setLineDash([]);
    // posts (the U of the gate, seen from above)
    ctx.shadowColor = 'rgba(40,20,5,0.4)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
    ctx.fillStyle = '#22252b';
    rr(ctx, -post.w / 2, -off - post.h, post.w, post.h, 3); ctx.fill();
    rr(ctx, -post.w / 2, off, post.w, post.h, 3); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = blocked ? '#ff3b3b' : '#7a1f1f';
    ctx.beginPath(); ctx.arc(0, -off - post.h / 2, 2.5, 0, TAU); ctx.fill();
    if (opts.selected) {
      ctx.strokeStyle = '#2f7de1'; ctx.lineWidth = 2.5;
      rr(ctx, -post.w / 2 - 4, -off - post.h - 4, post.w + 8, 2 * (off + post.h) + 8, 6); ctx.stroke();
    }
    ctx.restore();

    // LCD readout beside the gate, on the side away from the tape numbers
    const u = CV.dir(g.tr);
    const nx = u.y, ny = u.x; // screen normal away from the tape
    const passes = (opts.times || []).filter((e) => e.t <= t + 1e-9);
    const names = new Map(scene.carts.map((c) => [c.id, c.name]));
    const lines = passes.length ? passes.slice(-2).map((e) => `${names.get(e.id)}  ${e.t.toFixed(2)} s`) : ['--.-- s'];
    ctx.font = `700 12px ui-monospace, "SF Mono", Menlo, monospace`;
    const bw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 14;
    const bh = lines.length * 15 + 8;
    const cx = p.x + nx * (tw / 2 + 30 + bh / 2), cy = p.y + ny * (tw / 2 + 30 + bh / 2);
    ctx.save();
    ctx.shadowColor = 'rgba(40,20,5,0.4)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
    rr(ctx, cx - bw / 2 - 3, cy - bh / 2 - 3, bw + 6, bh + 6, 6);
    ctx.fillStyle = '#22252b'; ctx.fill();
    ctx.shadowColor = 'transparent';
    rr(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 3);
    ctx.fillStyle = '#b9d98a'; ctx.fill();
    ctx.fillStyle = '#1f2d12';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, cx, cy - bh / 2 + 11.5 + i * 15));
    ctx.restore();
  }

  // ---------- meter stick ----------
  function drawMeter(ctx, m, cam, opts) {
    const a = cam.toPx(m.x1, m.y1), b = cam.toPx(m.x2, m.y2);
    const lenM = Math.hypot(m.x2 - m.x1, m.y2 - m.y1);
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const h = 18;
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(ang);
    ctx.shadowColor = 'rgba(40,20,5,0.45)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
    rr(ctx, 0, -h / 2, L, h, 2);
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, '#f8e2a0'); g.addColorStop(1, '#e9c46a');
    ctx.fillStyle = g; ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 1; ctx.strokeStyle = '#a77d24'; ctx.stroke();
    ctx.strokeStyle = '#3a2a08';
    ctx.beginPath();
    const k = cam.k;
    const fine = k * 0.01 >= 3 ? 0.01 : k * 0.1 >= 4 ? 0.1 : 0.5;
    for (let s = 0; s <= lenM + 1e-9; s += fine) {
      const x = s * k;
      const whole = Math.abs(s - Math.round(s)) < 1e-6;
      const tenth = Math.abs(s * 10 - Math.round(s * 10)) < 1e-6;
      const half = Math.abs(s * 2 - Math.round(s * 2)) < 1e-6;
      const hh = whole ? h * 0.7 : half ? h * 0.5 : tenth ? h * 0.36 : h * 0.2;
      ctx.moveTo(x, -h / 2); ctx.lineTo(x, -h / 2 + hh);
    }
    ctx.stroke();
    ctx.restore();
    // numbers every metre (upright)
    ctx.save();
    ctx.fillStyle = '#3a2a08';
    ctx.font = `800 10px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const ux = (b.x - a.x) / (L || 1), uy = (b.y - a.y) / (L || 1);
    const nx = -uy, ny = ux;
    for (let s = 1; s < lenM - 0.15; s += 1) {
      const x = a.x + ux * s * k + nx * 4, y = a.y + uy * s * k + ny * 4;
      ctx.fillText(`${s}`, x + 7 * ux, y + 7 * uy);
    }
    bubble(ctx, `${lenM.toFixed(2)} m`, (a.x + b.x) / 2 - nx * 24, (a.y + b.y) / 2 - ny * 24, '#8a5a00');
    for (const q of [a, b]) {
      ctx.beginPath(); ctx.arc(q.x, q.y, 7, 0, TAU);
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = opts.selected ? '#2f7de1' : '#a77d24'; ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- whole scene ----------
  CV.drawWorld = (ctx, scene, sim, st, W, H) => {
    const cam = CV.camera(st.view, W, H);
    const t = st.t;
    const sel = st.selected;
    const editHandles = st.editable && t === 0 && st.tool === 'move';
    drawBench(ctx, cam, W, H);

    for (const tr of scene.tracks) {
      drawTrack(ctx, scene, tr, cam, {
        selected: sel && sel.type === 'track' && sel.id === tr.id,
        handles: editHandles,
      });
    }
    if (st.preview) {
      drawTrack(ctx, scene, st.preview, cam, { alpha: 0.55 });
      const e = CV.trackEnd(st.preview), q = cam.toPx(e.x, e.y);
      bubble(ctx, `${st.preview.length.toFixed(1)} m · ${Math.round(st.preview.angle)}°`, q.x, q.y - 26, '#2f7de1');
    }

    for (const gate of scene.gates) {
      drawGate(ctx, scene, sim, gate, cam, t, {
        selected: sel && sel.type === 'gate' && sel.id === gate.id,
        times: st.gateTimes && st.gateTimes.get(gate.id),
      });
    }

    const shapes = CV.cartShapes(scene, sim, cam, t);

    // strobe: a faded cart every whole second
    if (st.strobe) {
      for (const s of shapes) {
        for (let n = 0; n <= Math.floor(t + 1e-9); n++) {
          if (Math.abs(n - t) < 0.05) continue;
          const sn = CV.sAt(sim, s.cart.id, n);
          if (sn < -1e-6 || sn > s.tr.length + 1e-6) continue;
          drawCart(ctx, shapeAt(scene, cam, s.cart, s.tr, s.u, sn, 0), { alpha: 0.28, ghost: true });
        }
      }
    }
    // start positions after the run begins
    if (t > 0) {
      for (const s of shapes) {
        const g = shapeAt(scene, cam, s.cart, s.tr, s.u, s.cart.s0, 0);
        ctx.save();
        ctx.translate(g.p.x, g.p.y); ctx.rotate(g.ang);
        ctx.setLineDash([4, 4]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        rr(ctx, -g.len / 2, -g.wid / 2, g.len, g.wid, 6); ctx.stroke();
        ctx.restore();
      }
    }

    for (const s of shapes) drawCart(ctx, s, { selected: sel && sel.type === 'cart' && sel.id === s.cart.id });

    // velocity arrows
    for (const s of shapes) {
      if (!s.on) continue;
      const moving = Math.abs(s.v) > 1e-6;
      if (moving) {
        // start at the cart's front edge so the letter stays readable
        const ax = s.tip.x - s.p.x, ay = s.tip.y - s.p.y, al = Math.hypot(ax, ay);
        const off = al > s.len / 2 + 10 ? s.len / 2 : 0;
        drawArrow(ctx, s.p.x + (ax / al) * off, s.p.y + (ay / al) * off, s.tip.x, s.tip.y, s.cart.color);
      }
      if (moving || t === 0) {
        const nx = s.u.y, ny = s.u.x; // away from the tape side
        const mx = moving ? (s.p.x + s.tip.x) / 2 : s.p.x, my = moving ? (s.p.y + s.tip.y) / 2 : s.p.y;
        bubble(ctx, `${fmtSigned(s.v)} m/s`, mx + nx * (s.wid / 2 + 18), my + ny * (s.wid / 2 + 18), s.cart.color);
      }
      if (editHandles) {
        ctx.beginPath(); ctx.arc(s.tip.x, s.tip.y, 8, 0, TAU);
        ctx.fillStyle = '#fff'; ctx.fill();
        ctx.lineWidth = 3.5; ctx.strokeStyle = s.cart.color; ctx.stroke();
      }
    }

    for (const e of sim.events) {
      if (e.t > t + 1e-9) break;
      if (e.type !== 'collide') continue;
      const q = cam.toPx(e.x, e.y);
      burst(ctx, q.x, q.y, Math.max(26, Math.min(40, cam.k * 0.5)));
    }

    if (st.meter && st.meter.on) drawMeter(ctx, st.meter, cam, { selected: sel && sel.type === 'meter' });

    const p = st.prediction;
    if (p && p.meets && p.px != null) {
      const q = cam.toPx(p.px, p.py);
      pin(ctx, q.x, q.y, p.locked ? 'your guess' : null);
    }
    if (st.picking && st.hoverWorld) {
      const q = cam.toPx(st.hoverWorld.x, st.hoverWorld.y);
      ctx.globalAlpha = 0.55; pin(ctx, q.x, q.y, null); ctx.globalAlpha = 1;
    }
    return { cam, shapes };
  };

  // ---------- graph (light theme) ----------
  function niceStep(range, target) {
    const raw = range / Math.max(1, target);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  }
  CV.graphTime = (sim) => {
    const T = Math.min(Math.max(sim.tEnd * 1.08, 5), CV.TMAX);
    const step = niceStep(T, 8);
    return Math.ceil(T / step) * step;
  };
  CV.graphLayout = (W, H) => ({ l: 50, r: 12, t: 12, b: 32 });

  CV.drawGraph = (ctx, scene, sim, st, W, H) => {
    ctx.clearRect(0, 0, W, H);
    const g = CV.graphLayout(W, H);
    const pw = W - g.l - g.r, ph = H - g.t - g.b;
    if (pw < 50 || ph < 40) return;
    const T = CV.graphTime(sim);
    const carts = CV.validCarts(scene);
    const isX = st.graph === 'x';
    let y0, y1;
    if (isX) { y0 = 0; y1 = Math.max(1, ...carts.map((c) => CV.trackById(scene, c.trackId).length)); }
    else {
      const vm = Math.max(1, ...carts.map((c) => Math.abs(c.v)));
      const s = niceStep(vm, 3);
      y1 = Math.ceil((vm * 1.15) / s) * s; y0 = -y1;
    }
    const tx = (t) => g.l + (t / T) * pw;
    const ty = (y) => g.t + ph - ((y - y0) / (y1 - y0)) * ph;
    ctx.font = `600 10.5px ${FONT}`;
    ctx.fillStyle = '#6b7280';
    ctx.strokeStyle = '#eceef2';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const ts = niceStep(T, Math.max(4, Math.floor(pw / 60)));
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let t = 0; t <= T + 1e-9; t += ts) { ctx.moveTo(tx(t), g.t); ctx.lineTo(tx(t), g.t + ph); ctx.fillText(`${+t.toFixed(2)}`, tx(t), g.t + ph + 4); }
    const ys = niceStep(y1 - y0, Math.max(3, Math.floor(ph / 30)));
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let y = Math.ceil(y0 / ys) * ys; y <= y1 + 1e-9; y += ys) { ctx.moveTo(g.l, ty(y)); ctx.lineTo(g.l + pw, ty(y)); ctx.fillText(`${+y.toFixed(2)}`, g.l - 5, ty(y)); }
    ctx.stroke();
    ctx.strokeStyle = '#9ca3af';
    ctx.beginPath(); ctx.moveTo(g.l, g.t); ctx.lineTo(g.l, g.t + ph); ctx.lineTo(g.l + pw, g.t + ph);
    if (y0 < 0) { ctx.moveTo(g.l, ty(0)); ctx.lineTo(g.l + pw, ty(0)); }
    ctx.stroke();
    ctx.fillStyle = '#374151';
    ctx.font = `700 11px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('time (s)', g.l + pw / 2, H - 1);
    ctx.save(); ctx.translate(11, g.t + ph / 2); ctx.rotate(-Math.PI / 2); ctx.textBaseline = 'middle';
    ctx.fillText(isX ? 'position on track (m)' : 'velocity (m/s)', 0, 0); ctx.restore();

    const tShow = Math.min(st.t, T);
    ctx.save();
    ctx.beginPath(); ctx.rect(g.l, g.t - 2, pw + 2, ph + 4); ctx.clip();
    for (const c of carts) {
      const segs = sim.segs.get(c.id);
      ctx.strokeStyle = c.color; ctx.lineWidth = 3; ctx.lineJoin = 'round';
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
    ctx.restore();

    if (st.hover && st.hover.x >= g.l && st.hover.x <= g.l + pw) {
      const t = ((st.hover.x - g.l) / pw) * T;
      ctx.strokeStyle = 'rgba(55,65,81,0.35)';
      ctx.beginPath(); ctx.moveTo(tx(t), g.t); ctx.lineTo(tx(t), g.t + ph); ctx.stroke();
      const lines = [`t = ${fmt(t)} s`];
      if (t <= tShow + 1e-9) for (const c of carts) lines.push([c, `${c.name}: ${fmt(isX ? CV.sAt(sim, c.id, t) : CV.velAt(sim, c.id, t))} ${isX ? 'm' : 'm/s'}`]);
      ctx.font = `600 11.5px ${FONT}`;
      const bw = Math.max(...lines.map((l) => ctx.measureText(typeof l === 'string' ? l : l[1]).width)) + 18;
      const bh = lines.length * 16 + 6;
      let bx = tx(t) + 8;
      if (bx + bw > W - 2) bx = tx(t) - bw - 8;
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#e5e7eb';
      rr(ctx, bx, g.t + 4, bw, bh, 6); ctx.fill(); ctx.stroke();
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      lines.forEach((l, i) => {
        const yy = g.t + 4 + 11 + i * 16;
        if (typeof l === 'string') { ctx.fillStyle = '#111827'; ctx.fillText(l, bx + 9, yy); } else {
          ctx.fillStyle = l[0].color; ctx.fillRect(bx + 9, yy - 2, 8, 4);
          ctx.fillStyle = '#111827'; ctx.fillText(l[1], bx + 21, yy);
        }
      });
    }
  };
})();
