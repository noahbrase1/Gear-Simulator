// Constant Velocity Carts — model.
// Tracks are straight segments on a flat 2D table (metres, y up). Each cart rides
// one track at constant velocity. Carts are treated as disks of diameter D for
// collisions, so carts on crossing or nearby tracks can hit each other too.
// Motion is piecewise linear, so every event is solved exactly (no time steps).
(function () {
  'use strict';
  const CV = (window.CV = window.CV || {});
  const EPS = 1e-9;
  const RAD = Math.PI / 180;
  CV.TMAX = 60;
  CV.COLORS = ['#e8453c', '#2f7de1', '#2fb36b', '#f39a1e', '#8b5cf6', '#14b8a6', '#ec4899', '#eab308'];
  CV.NAMES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  // ends: 'stop' = bumpers at both ends, 'off' = carts roll off the track
  CV.newScene = () => ({ cartSize: 0.5, ends: 'stop', tracks: [], carts: [], gates: [], nextId: 1 });

  CV.addTrack = (scene, props) => {
    const used = new Set(scene.tracks.map((t) => t.name));
    let n = 1;
    while (used.has(String(n))) n++;
    const tr = { id: scene.nextId++, name: String(n), x: 2, y: 6, angle: 0, length: 16, ...props };
    scene.tracks.push(tr);
    return tr;
  };

  CV.addCart = (scene, props) => {
    const used = new Set(scene.carts.map((c) => c.name));
    const name = [...CV.NAMES].find((n) => !used.has(n)) || '?';
    const usedC = new Set(scene.carts.map((c) => c.color));
    const color = CV.COLORS.find((c) => !usedC.has(c)) || CV.COLORS[scene.carts.length % CV.COLORS.length];
    const cart = { id: scene.nextId++, name, color, trackId: scene.tracks[0] && scene.tracks[0].id, s0: 1, v: 1, ...props };
    scene.carts.push(cart);
    return cart;
  };

  CV.trackById = (scene, id) => scene.tracks.find((t) => t.id === id);
  CV.dir = (tr) => ({ x: Math.cos(tr.angle * RAD), y: Math.sin(tr.angle * RAD) });
  CV.pointOn = (tr, s) => ({ x: tr.x + s * Math.cos(tr.angle * RAD), y: tr.y + s * Math.sin(tr.angle * RAD) });
  CV.trackEnd = (tr) => CV.pointOn(tr, tr.length);

  // Where two track lines cross (null if parallel). sA, sB: distance along each track.
  CV.crossing = (ta, tb) => {
    const ua = CV.dir(ta), ub = CV.dir(tb);
    const den = ua.x * ub.y - ua.y * ub.x;
    if (Math.abs(den) < 1e-9) return null;
    const dx = tb.x - ta.x, dy = tb.y - ta.y;
    const sA = (dx * ub.y - dy * ub.x) / den;
    const sB = (dx * ua.y - dy * ua.x) / den;
    const p = CV.pointOn(ta, sA);
    return { sA, sB, x: p.x, y: p.y, within: sA >= -EPS && sA <= ta.length + EPS && sB >= -EPS && sB <= tb.length + EPS };
  };

  CV.validCarts = (scene) => scene.carts.filter((c) => CV.trackById(scene, c.trackId));

  CV.validate = (scene) => {
    const problems = [];
    const h = scene.cartSize / 2;
    const carts = CV.validCarts(scene);
    for (const c of carts) {
      const tr = CV.trackById(scene, c.trackId);
      if (c.s0 < h - EPS || c.s0 > tr.length - h + EPS) problems.push(`Cart ${c.name} starts off the end of track ${tr.name}.`);
    }
    for (let i = 0; i < carts.length; i++) {
      for (let j = i + 1; j < carts.length; j++) {
        const a = CV.pointOn(CV.trackById(scene, carts[i].trackId), carts[i].s0);
        const b = CV.pointOn(CV.trackById(scene, carts[j].trackId), carts[j].s0);
        if (Math.hypot(a.x - b.x, a.y - b.y) < scene.cartSize - 1e-6) problems.push(`Carts ${carts[i].name} and ${carts[j].name} start overlapping.`);
      }
    }
    return problems;
  };

  // First time t >= 0 at which |p + w t| = D while closing in, or null.
  function contactTime(px, py, wx, wy, D) {
    const a = wx * wx + wy * wy;
    if (a < EPS) return null;
    const b = 2 * (px * wx + py * wy);
    if (b >= 0) return null; // not approaching
    const c = px * px + py * py - D * D;
    if (c <= 0) return 0;    // already touching
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    return (-b - Math.sqrt(disc)) / (2 * a);
  }

  CV.simulate = (scene) => {
    const D = scene.cartSize, h = D / 2;
    const open = scene.ends === 'off';
    const carts = CV.validCarts(scene).map((c) => {
      const tr = CV.trackById(scene, c.trackId);
      return { id: c.id, tr, u: CV.dir(tr), s: c.s0, v: c.v, segs: [{ t: 0, s: c.s0, v: c.v }] };
    });
    const pos = (c) => CV.pointOn(c.tr, c.s);
    const onTrack = (c, s) => s >= -EPS && s <= c.tr.length + EPS;
    const events = [];
    let t = 0;

    for (let guard = 0; guard < 2000; guard++) {
      const cands = [];
      for (let i = 0; i < carts.length; i++) {
        for (let j = i + 1; j < carts.length; j++) {
          const a = carts[i], b = carts[j];
          if (Math.abs(a.v) < EPS && Math.abs(b.v) < EPS) continue;
          const pa = pos(a), pb = pos(b);
          const dt = contactTime(pb.x - pa.x, pb.y - pa.y, b.v * b.u.x - a.v * a.u.x, b.v * b.u.y - a.v * a.u.y, D);
          if (dt == null) continue;
          if (open && (!onTrack(a, a.s + a.v * dt) || !onTrack(b, b.s + b.v * dt))) continue;
          cands.push({ dt, type: 'collide', a, b });
        }
      }
      if (!open) {
        for (const c of carts) {
          if (c.v > EPS) cands.push({ dt: Math.max(0, (c.tr.length - h - c.s) / c.v), type: 'end', c, side: 1 });
          else if (c.v < -EPS) cands.push({ dt: Math.max(0, (h - c.s) / c.v), type: 'end', c, side: -1 });
        }
      }
      if (!cands.length) break;
      const dt = Math.min(...cands.map((e) => e.dt));
      if (t + dt > CV.TMAX) break;
      for (const c of carts) c.s += c.v * dt;
      t += dt;
      const changed = new Set();
      for (const e of cands) {
        if (e.dt > dt + 1e-9) continue;
        if (e.type === 'collide') {
          if (Math.abs(e.a.v) < EPS && Math.abs(e.b.v) < EPS) continue;
          const pa = pos(e.a), pb = pos(e.b);
          events.push({ t, type: 'collide', ids: [e.a.id, e.b.id], x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 });
          e.a.v = 0; e.b.v = 0;
          changed.add(e.a); changed.add(e.b);
        } else if (Math.abs(e.c.v) > EPS) {
          const p = pos(e.c);
          events.push({ t, type: 'end', ids: [e.c.id], x: p.x, y: p.y, side: e.side, trackId: e.c.tr.id });
          e.c.v = 0;
          changed.add(e.c);
        }
      }
      for (const c of changed) c.segs.push({ t, s: c.s, v: 0 });
    }

    const lastT = events.length ? events[events.length - 1].t : 0;
    let tEnd = lastT;
    for (const c of carts) {
      const sg = c.segs[c.segs.length - 1];
      if (Math.abs(sg.v) < EPS) continue;
      if (!open) { tEnd = CV.TMAX; break; }
      const edge = sg.v > 0 ? c.tr.length + h : -h; // until it has rolled off
      tEnd = Math.max(tEnd, sg.t + (edge - sg.s) / sg.v);
    }
    tEnd = Math.min(tEnd, CV.TMAX);

    return {
      segs: new Map(carts.map((c) => [c.id, c.segs])),
      tracks: new Map(carts.map((c) => [c.id, c.tr])),
      events, tEnd, D,
    };
  };

  function seg(sim, id, t) {
    const s = sim.segs.get(id);
    if (!s) return null;
    let k = 0;
    while (k + 1 < s.length && s[k + 1].t <= t + EPS) k++;
    return s[k];
  }
  CV.sAt = (sim, id, t) => { const g = seg(sim, id, t); return g ? g.s + g.v * (t - g.t) : NaN; };
  CV.velAt = (sim, id, t) => { const g = seg(sim, id, t); return g ? g.v : NaN; };
  CV.posAt = (sim, id, t) => CV.pointOn(sim.tracks.get(id), CV.sAt(sim, id, t));
  CV.onTrackAt = (sim, id, t) => {
    const s = CV.sAt(sim, id, t), tr = sim.tracks.get(id);
    return s >= -1e-6 && s <= tr.length + 1e-6;
  };

  CV.meeting = (sim, ida, idb) => {
    const e = sim.events.find((ev) => ev.type === 'collide' && ev.ids.includes(ida) && ev.ids.includes(idb));
    return e ? { t: e.t, x: e.x, y: e.y } : null;
  };

  // Closest the two carts' centres get (over the whole run).
  CV.closest = (sim, ida, idb) => {
    const times = [...new Set([0, ...sim.segs.get(ida).map((g) => g.t), ...sim.segs.get(idb).map((g) => g.t), sim.tEnd])]
      .filter((t) => t <= sim.tEnd + EPS).sort((a, b) => a - b);
    let best = { d: Infinity, t: 0 };
    for (let i = 0; i < times.length; i++) {
      const t0 = times[i], t1 = i + 1 < times.length ? times[i + 1] : t0;
      const pa = CV.posAt(sim, ida, t0), pb = CV.posAt(sim, idb, t0);
      const ua = CV.dir(sim.tracks.get(ida)), ub = CV.dir(sim.tracks.get(idb));
      const va = CV.velAt(sim, ida, t0), vb = CV.velAt(sim, idb, t0);
      const px = pb.x - pa.x, py = pb.y - pa.y;
      const wx = vb * ub.x - va * ua.x, wy = vb * ub.y - va * ua.y;
      const w2 = wx * wx + wy * wy;
      let tau = w2 > EPS ? -(px * wx + py * wy) / w2 : 0;
      tau = Math.max(0, Math.min(t1 - t0, tau));
      const d = Math.hypot(px + wx * tau, py + wy * tau);
      if (d < best.d - 1e-9) best = { d, t: t0 + tau };
    }
    return best;
  };

  // Times at which carts on the gate's track pass through it (centre crosses the beam).
  CV.gateTimes = (scene, sim, gate) => {
    const out = [];
    for (const c of CV.validCarts(scene)) {
      if (c.trackId !== gate.trackId) continue;
      const segs = sim.segs.get(c.id);
      for (let i = 0; i < segs.length; i++) {
        const g = segs[i];
        const t1 = i + 1 < segs.length ? segs[i + 1].t : sim.tEnd;
        if (Math.abs(g.v) < EPS) continue;
        const tc = g.t + (gate.s - g.s) / g.v;
        if (tc >= g.t - 1e-9 && tc <= t1 + 1e-9) out.push({ t: Math.max(0, tc), id: c.id });
      }
    }
    return out.sort((a, b) => a.t - b.t);
  };
})();
