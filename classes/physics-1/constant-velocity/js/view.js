// Constant Velocity Carts — drawing the tracks and the graphs.
(function () {
  'use strict';
  const CV = window.CV;

  const ROW_H = 128;
  const TOP = 8;

  // Geometry shared by drawing and hit testing.
  CV.trackLayout = (scene, W) => {
    const padL = 64, padR = 28;
    const scale = (W - padL - padR) / (scene.max - scene.min);
    const lay = {
      padL, padR, scale, W,
      height: TOP + scene.trackCount * ROW_H + 4,
      xToPx: (x) => padL + (x - scene.min) * scale,
      pxToX: (px) => scene.min + (px - padL) / scale,
      rowTop: (k) => TOP + k * ROW_H,
      railY: (k) => TOP + k * ROW_H + 84,
      cartW: () => (scene.cartLength > 0 ? Math.max(scene.cartLength * scale, 12) : 36),
      trackAt: (y) => Math.max(0, Math.min(scene.trackCount - 1, Math.floor((y - TOP) / ROW_H))),
    };
    return lay;
  };

  // Hit boxes for the cart bodies and velocity handles at time t.
  CV.cartShapes = (scene, sim, lay, t) => {
    const w = lay.cartW();
    const shapes = scene.carts.filter((c) => c.track < scene.trackCount).map((c) => {
      const x = sim ? CV.posAt(sim, c.id, t) : c.x0;
      const v = sim ? CV.velAt(sim, c.id, t) : c.v;
      return { cart: c, x, v, px: lay.xToPx(x), rail: lay.railY(c.track) };
    });
    // Point carts can sit at the same spot (e.g. after a crash): draw overlapping
    // ones side by side. Their position markers stay at the true position.
    const drawX = new Map(shapes.map((s) => [s, s.px]));
    if (scene.cartLength === 0) {
      for (let k = 0; k < scene.trackCount; k++) {
        const row = shapes.filter((s) => s.cart.track === k).sort((a, b) => a.px - b.px || a.cart.x0 - b.cart.x0);
        let i = 0;
        while (i < row.length) {
          let j = i;
          while (j + 1 < row.length && row[j + 1].px - row[j].px < w - 0.5) j++;
          if (j > i) {
            const mid = row.slice(i, j + 1).reduce((a, s) => a + s.px, 0) / (j - i + 1);
            for (let q = i; q <= j; q++) drawX.set(row[q], mid + (q - i - (j - i) / 2) * (w + 2));
          }
          i = j + 1;
        }
      }
    }
    return shapes.map((s) => {
      const dx = drawX.get(s);
      const body = { x: dx - w / 2, y: s.rail - 34, w, h: 26 };
      const arrowY = body.y - 16;
      return { ...s, dx, body, arrowY, tip: { x: dx + s.v * lay.scale, y: arrowY } };
    });
  };

  function niceStep(range, target) {
    const raw = range / target;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  }
  CV.niceStep = niceStep;

  const fmt = (v, d = 2) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(d);
  const fmtSigned = (v) => (v > 0.0049 ? '+' : v < -0.0049 ? '−' : '') + Math.abs(v).toFixed(1);

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
  }

  function arrow(ctx, x0, y, x1, color, width) {
    const dir = Math.sign(x1 - x0);
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1 - dir * 7, y); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x1, y); ctx.lineTo(x1 - dir * 10, y - 5.5); ctx.lineTo(x1 - dir * 10, y + 5.5);
    ctx.closePath(); ctx.fill();
  }

  function burst(ctx, x, y, r, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rr = i % 2 ? r * 0.45 : r;
      const px = x + rr * Math.cos(a), py = y + rr * Math.sin(a);
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  CV.drawTracks = (ctx, scene, sim, st, W, H) => {
    const lay = CV.trackLayout(scene, W);
    const t = st.t;
    ctx.clearRect(0, 0, W, H);
    const x0px = lay.xToPx(scene.min), x1px = lay.xToPx(scene.max);
    const tickStep = niceStep(scene.max - scene.min, Math.max(4, Math.floor((x1px - x0px) / 55)));
    const minor = tickStep / (String(tickStep)[0] === '2' ? 4 : 5);

    for (let k = 0; k < scene.trackCount; k++) {
      const rail = lay.railY(k);
      const top = lay.rowTop(k);
      // label
      ctx.fillStyle = '#9aa3b2';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`Track ${k + 1}`, 10, top + 14);
      // rail
      ctx.fillStyle = '#2a303a';
      ctx.fillRect(x0px, rail, x1px - x0px, 6);
      // end stops
      if (scene.ends === 'stop') {
        ctx.fillStyle = '#566070';
        ctx.fillRect(x0px - 6, rail - 22, 6, 28);
        ctx.fillRect(x1px, rail - 22, 6, 28);
      } else {
        ctx.fillStyle = '#566070';
        ctx.beginPath(); ctx.moveTo(x0px, rail); ctx.lineTo(x0px - 10, rail + 3); ctx.lineTo(x0px, rail + 6); ctx.fill();
        ctx.beginPath(); ctx.moveTo(x1px, rail); ctx.lineTo(x1px + 10, rail + 3); ctx.lineTo(x1px, rail + 6); ctx.fill();
      }
      // ticks
      ctx.strokeStyle = '#4a5363';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const startMinor = Math.ceil((scene.min - 1e-9) / minor) * minor;
      for (let x = startMinor; x <= scene.max + 1e-9; x += minor) {
        const px = lay.xToPx(x);
        ctx.moveTo(px, rail + 6); ctx.lineTo(px, rail + 10);
      }
      ctx.stroke();
      ctx.strokeStyle = '#7a8394';
      ctx.beginPath();
      ctx.fillStyle = '#9aa3b2';
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const start = Math.ceil((scene.min - 1e-9) / tickStep) * tickStep;
      for (let x = start; x <= scene.max + 1e-9; x += tickStep) {
        const px = lay.xToPx(x);
        ctx.moveTo(px, rail + 6); ctx.lineTo(px, rail + 14);
        ctx.fillText(`${+x.toFixed(2)}`, px, rail + 16);
      }
      ctx.stroke();
      if (k === scene.trackCount - 1) {
        ctx.textAlign = 'left';
        ctx.fillText('m', x1px + 10, rail + 16);
      }
    }

    // passes: dashed line joining the two tracks where they met
    for (const e of sim.events) {
      if (e.t > t + 1e-9) break;
      if (e.type !== 'pass') continue;
      const [a, b] = e.ids.map((id) => sim.byId.get(id));
      const px = lay.xToPx(e.x);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(230,233,238,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, lay.railY(Math.min(a.track, b.track)) + 3);
      ctx.lineTo(px, lay.railY(Math.max(a.track, b.track)) + 3);
      ctx.stroke();
      ctx.restore();
    }

    const shapes = CV.cartShapes(scene, sim, lay, t);

    // clip carts to the track (open ends let them roll off)
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0px - (scene.ends === 'stop' ? 0 : 30), 0, x1px - x0px + (scene.ends === 'stop' ? 0 : 60), H);
    ctx.clip();

    // start positions (ghosts) and motion map
    for (const s of shapes) {
      const c = s.cart;
      if (t > 0) {
        const gx = lay.xToPx(c.x0);
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = c.color;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 1.2;
        roundRect(ctx, gx - s.body.w / 2, s.body.y, s.body.w, s.body.h, 5);
        ctx.stroke();
        ctx.restore();
      }
      if (st.showMap) {
        ctx.fillStyle = c.color;
        const dotY = s.rail + 38 + (scene.carts.filter((o) => o.track === c.track).indexOf(c) % 3) * 7;
        for (let k = 0; k <= Math.floor(t + 1e-9); k++) {
          const px = lay.xToPx(CV.posAt(sim, c.id, k));
          ctx.beginPath(); ctx.arc(px, dotY, 3, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // carts
    for (const s of shapes) {
      const c = s.cart, b = s.body;
      const sel = st.selected === c.id;
      // body
      roundRect(ctx, b.x, b.y, b.w, b.h, 5);
      ctx.fillStyle = c.color;
      ctx.fill();
      ctx.lineWidth = sel ? 2.5 : 1;
      ctx.strokeStyle = sel ? '#ffffff' : 'rgba(0,0,0,0.4)';
      ctx.stroke();
      // wheels
      ctx.fillStyle = '#1c2027';
      const wr = 4.5;
      for (const wx of b.w > 20 ? [b.x + b.w * 0.25, b.x + b.w * 0.75] : [b.x + b.w / 2]) {
        ctx.beginPath(); ctx.arc(wx, s.rail - wr - 0.5, wr, 0, Math.PI * 2); ctx.fill();
      }
      // name
      ctx.fillStyle = '#14171c';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (b.w >= 14) ctx.fillText(c.name, s.dx, b.y + b.h / 2 - 1);
      // position marker for point carts
      if (scene.cartLength === 0) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.moveTo(s.px, s.rail + 2); ctx.lineTo(s.px - 4, s.rail - 5); ctx.lineTo(s.px + 4, s.rail - 5); ctx.closePath(); ctx.fill();
      }

      // velocity arrow
      if (st.showArrows && (t === 0 || Math.abs(s.v) > 1e-6)) {
        const vShow = s.v;
        const label = `${fmtSigned(vShow)} m/s`;
        if (Math.abs(vShow) > 1e-6) arrow(ctx, s.dx, s.arrowY, s.dx + vShow * lay.scale, c.color, 3);
        ctx.fillStyle = '#e6e9ee';
        ctx.font = '600 11.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(label, s.dx + (vShow * lay.scale) / 2, s.arrowY - 7);
      }
      if (st.editable && t === 0) {
        ctx.beginPath();
        ctx.arc(s.tip.x, s.arrowY, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = '#14171c';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = c.color;
        ctx.stroke();
      }
    }
    ctx.restore();

    // collisions so far
    for (const e of sim.events) {
      if (e.t > t + 1e-9) break;
      if (e.type === 'collide') burst(ctx, lay.xToPx(e.x), lay.railY(e.track) - 21, 13, 'rgba(255,214,102,0.9)');
    }
    return lay;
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
    const carts = scene.carts.filter((c) => c.track < scene.trackCount);
    const isX = st.graph === 'x';
    let y0, y1;
    if (isX) { y0 = scene.min; y1 = scene.max; } else {
      const vm = Math.max(1, ...carts.map((c) => Math.abs(c.v)));
      const s = niceStep(vm, 3);
      y1 = Math.ceil((vm * 1.15) / s) * s; y0 = -y1;
    }
    const tx = (t) => g.l + (t / T) * pw;
    const ty = (y) => g.t + ph - ((y - y0) / (y1 - y0)) * ph;
    g.T = T; g.tx = tx; g.ty = ty; g.y0 = y0; g.y1 = y1;

    // grid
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
    const ys = niceStep(y1 - y0, Math.max(3, Math.floor(ph / 40)));
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let y = Math.ceil(y0 / ys) * ys; y <= y1 + 1e-9; y += ys) {
      ctx.moveTo(g.l, ty(y)); ctx.lineTo(g.l + pw, ty(y));
      ctx.fillText(`${+y.toFixed(2)}`, g.l - 6, ty(y));
    }
    ctx.stroke();
    // axes
    ctx.strokeStyle = '#4a5363';
    ctx.beginPath();
    ctx.moveTo(g.l, g.t); ctx.lineTo(g.l, g.t + ph); ctx.lineTo(g.l + pw, g.t + ph);
    if (!isX) { ctx.moveTo(g.l, ty(0)); ctx.lineTo(g.l + pw, ty(0)); }
    ctx.stroke();
    ctx.fillStyle = '#c3c9d3';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('time (s)', g.l + pw / 2, H - 2);
    ctx.save();
    ctx.translate(14, g.t + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = 'middle';
    ctx.fillText(isX ? 'position (m)' : 'velocity (m/s)', 0, 0);
    ctx.restore();

    const tShow = st.fullGraph ? T : Math.min(st.t, T);

    ctx.save();
    ctx.beginPath(); ctx.rect(g.l, g.t - 2, pw + 2, ph + 4); ctx.clip();
    for (const c of carts) {
      const segs = sim.segs.get(c.id);
      ctx.strokeStyle = c.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (s.t > tShow + 1e-9) break;
        const tEndSeg = Math.min(i + 1 < segs.length ? segs[i + 1].t : T, tShow);
        if (isX) {
          if (!started) { ctx.moveTo(tx(s.t), ty(s.x)); started = true; } else ctx.lineTo(tx(s.t), ty(s.x));
          ctx.lineTo(tx(tEndSeg), ty(s.x + s.v * (tEndSeg - s.t)));
        } else {
          if (!started) { ctx.moveTo(tx(s.t), ty(s.v)); started = true; } else ctx.lineTo(tx(s.t), ty(s.v));
          ctx.lineTo(tx(tEndSeg), ty(s.v));
        }
      }
      ctx.stroke();
    }
    // meeting markers
    if (isX) {
      for (const e of sim.events) {
        if (e.t > tShow + 1e-9) break;
        if (e.type !== 'collide' && e.type !== 'pass') continue;
        ctx.beginPath(); ctx.arc(tx(e.t), ty(e.x), 5, 0, Math.PI * 2);
        ctx.fillStyle = e.type === 'collide' ? '#ffd666' : '#14171c';
        ctx.fill();
        ctx.strokeStyle = '#ffd666'; ctx.lineWidth = 2; ctx.stroke();
      }
      // the student's prediction
      const p = st.prediction;
      if (p && p.locked && p.meets && isFinite(p.tp) && isFinite(p.xp)) {
        const px = tx(p.tp), py = ty(p.xp);
        ctx.strokeStyle = '#ff7ad9'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(px - 6, py - 6); ctx.lineTo(px + 6, py + 6); ctx.moveTo(px + 6, py - 6); ctx.lineTo(px - 6, py + 6); ctx.stroke();
        ctx.fillStyle = '#ff7ad9'; ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        ctx.fillText('your prediction', px + 8, py - 4);
      }
    }
    ctx.restore();

    // time cursor
    if (st.t > 0 && st.t <= T) {
      ctx.strokeStyle = 'rgba(230,233,238,0.5)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(tx(st.t), g.t); ctx.lineTo(tx(st.t), g.t + ph); ctx.stroke();
      ctx.setLineDash([]);
    }

    // legend
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    let lx = g.l + pw - 8;
    ctx.textAlign = 'right';
    for (const c of carts.slice().reverse()) {
      const w = ctx.measureText(c.name).width;
      ctx.fillStyle = '#e6e9ee';
      ctx.fillText(c.name, lx, g.t + 12);
      ctx.fillStyle = c.color;
      ctx.fillRect(lx - w - 20, g.t + 10, 14, 4);
      lx -= w + 32;
    }

    // hover readout
    if (st.hover && st.hover.x >= g.l && st.hover.x <= g.l + pw) {
      const t = ((st.hover.x - g.l) / pw) * T;
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.moveTo(tx(t), g.t); ctx.lineTo(tx(t), g.t + ph); ctx.stroke();
      const lines = [`t = ${fmt(t)} s`];
      if (t <= tShow + 1e-9) {
        for (const c of carts) {
          const val = isX ? CV.posAt(sim, c.id, t) : CV.velAt(sim, c.id, t);
          lines.push([c, `${c.name}: ${fmt(val)} ${isX ? 'm' : 'm/s'}`]);
        }
      }
      ctx.font = '12px system-ui, sans-serif';
      const bw = Math.max(...lines.map((l) => ctx.measureText(typeof l === 'string' ? l : l[1]).width)) + 20;
      const bh = lines.length * 17 + 8;
      let bx = tx(t) + 10;
      if (bx + bw > W - 4) bx = tx(t) - bw - 10;
      const by = g.t + 24;
      ctx.fillStyle = 'rgba(20,23,28,0.94)';
      ctx.strokeStyle = '#2c313b';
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
