// Constant Velocity Carts — model.
// Motion is piecewise linear, so instead of stepping the simulation forward in
// small time steps we solve for each event (collision, end of track) exactly
// and store every cart's motion as segments.
(function () {
  'use strict';
  const CV = (window.CV = window.CV || {});
  const EPS = 1e-9;
  CV.TMAX = 60; // seconds
  CV.COLORS = ['#e0b04f', '#5ec8b8', '#e0566b', '#86aacb', '#b48ee0', '#7ed36f', '#f08a4b', '#d7d7d7'];
  CV.NAMES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  // ends: 'stop' = bumpers at both ends, 'off' = carts roll off the track
  CV.newScene = () => ({ min: 0, max: 20, trackCount: 2, cartLength: 0, ends: 'stop', carts: [], nextId: 1 });

  CV.addCart = (scene, props) => {
    const used = new Set(scene.carts.map((c) => c.name));
    const name = [...CV.NAMES].find((n) => !used.has(n)) || '?';
    const used_c = new Set(scene.carts.map((c) => c.color));
    const color = CV.COLORS.find((c) => !used_c.has(c)) || CV.COLORS[scene.carts.length % CV.COLORS.length];
    const cart = { id: scene.nextId++, name, color, track: 0, x0: scene.min + 1, v: 1, ...props };
    scene.carts.push(cart);
    return cart;
  };

  // Problems that make the setup impossible (shown to the student).
  CV.validate = (scene) => {
    const problems = [];
    const L = scene.cartLength;
    for (const c of scene.carts) {
      if (c.x0 - L / 2 < scene.min - EPS || c.x0 + L / 2 > scene.max + EPS) problems.push(`Cart ${c.name} starts off the track.`);
    }
    for (let k = 0; k < scene.trackCount; k++) {
      const list = scene.carts.filter((c) => c.track === k).sort((a, b) => a.x0 - b.x0);
      for (let i = 0; i + 1 < list.length; i++) {
        if (list[i + 1].x0 - list[i].x0 < L - EPS) problems.push(`Carts ${list[i].name} and ${list[i + 1].name} overlap.`);
      }
    }
    return problems;
  };

  CV.simulate = (scene) => {
    const L = scene.cartLength;
    const lo = scene.min + L / 2, hi = scene.max - L / 2;
    const open = scene.ends === 'off';
    const onTrack = (x) => x >= scene.min - EPS && x <= scene.max + EPS;
    const carts = scene.carts
      .filter((c) => c.track < scene.trackCount)
      .map((c) => ({ id: c.id, name: c.name, track: c.track, x: c.x0, v: c.v, segs: [{ t: 0, x: c.x0, v: c.v }] }));
    const events = [];
    let t = 0;

    for (let guard = 0; guard < 1000; guard++) {
      const cands = [];
      for (let k = 0; k < scene.trackCount; k++) {
        // carts never pass on a track, so only neighbours can collide
        const list = carts.filter((c) => c.track === k).sort((a, b) => a.x - b.x || a.v - b.v);
        for (let i = 0; i + 1 < list.length; i++) {
          const a = list[i], b = list[i + 1];
          const closing = a.v - b.v;
          if (closing <= EPS) continue;
          const dt = Math.max(0, b.x - a.x - L) / closing;
          if (open && !onTrack(a.x + a.v * dt + L / 2)) continue; // would meet beyond the end
          cands.push({ dt, type: 'collide', a, b });
        }
      }
      for (const c of carts) {
        if (open) break;
        if (c.v > EPS) cands.push({ dt: Math.max(0, (hi - c.x) / c.v), type: 'end', c, side: 1 });
        else if (c.v < -EPS) cands.push({ dt: Math.max(0, (lo - c.x) / c.v), type: 'end', c, side: -1 });
      }
      if (!cands.length) break;
      const dt = Math.min(...cands.map((e) => e.dt));
      if (t + dt > CV.TMAX) break;

      for (const c of carts) c.x += c.v * dt;
      t += dt;
      const changed = new Set();
      for (const e of cands) {
        if (e.dt > dt + 1e-9) continue;
        if (e.type === 'collide') {
          events.push({ t, type: 'collide', ids: [e.a.id, e.b.id], track: e.a.track, x: e.a.x + L / 2 });
          e.a.v = 0; e.b.v = 0;
          changed.add(e.a); changed.add(e.b);
        } else if (Math.abs(e.c.v) > EPS) {
          events.push({ t, type: 'end', ids: [e.c.id], track: e.c.track, x: e.c.x, side: e.side });
          e.c.v = 0;
          changed.add(e.c);
        }
      }
      for (const c of changed) c.segs.push({ t, x: c.x, v: 0 });
    }

    const moving = carts.some((c) => Math.abs(c.v) > EPS);
    const lastT = events.length ? events[events.length - 1].t : 0;
    const segs = new Map(carts.map((c) => [c.id, c.segs]));
    let tEnd = moving ? CV.TMAX : lastT;
    if (open) {
      // run until the last moving cart has rolled off
      tEnd = lastT;
      for (const c of carts) {
        const sg = c.segs[c.segs.length - 1];
        if (Math.abs(sg.v) < EPS) continue;
        const edge = sg.v > 0 ? scene.max + L / 2 : scene.min - L / 2;
        tEnd = Math.max(tEnd, sg.t + (edge - sg.x) / sg.v);
      }
      tEnd = Math.min(tEnd, CV.TMAX);
    }
    const sim = { segs, events, tEnd, L };

    // passes between carts on different tracks
    const byId = new Map(scene.carts.map((c) => [c.id, c]));
    for (let i = 0; i < carts.length; i++) {
      for (let j = i + 1; j < carts.length; j++) {
        const a = carts[i], b = carts[j];
        if (a.track === b.track) continue;
        const m = firstCrossing(sim, a.id, b.id);
        if (m && onTrack(m.x)) events.push({ t: m.t, type: 'pass', ids: [a.id, b.id], track: null, x: m.x });
      }
    }
    events.sort((p, q) => p.t - q.t);
    sim.byId = byId;
    return sim;
  };

  function seg(sim, id, t) {
    const s = sim.segs.get(id);
    if (!s) return null;
    let k = 0;
    while (k + 1 < s.length && s[k + 1].t <= t + EPS) k++;
    return s[k];
  }
  CV.posAt = (sim, id, t) => { const s = seg(sim, id, t); return s ? s.x + s.v * (t - s.t) : NaN; };
  CV.velAt = (sim, id, t) => { const s = seg(sim, id, t); return s ? s.v : NaN; };

  // First time two carts (on different tracks) are at the same position.
  function firstCrossing(sim, ida, idb) {
    const times = [...new Set([0, ...sim.segs.get(ida).map((s) => s.t), ...sim.segs.get(idb).map((s) => s.t), sim.tEnd])]
      .filter((t) => t <= sim.tEnd + EPS).sort((a, b) => a - b);
    for (let i = 0; i < times.length; i++) {
      const t0 = times[i];
      const t1 = i + 1 < times.length ? times[i + 1] : t0;
      const d0 = CV.posAt(sim, idb, t0) - CV.posAt(sim, ida, t0);
      if (Math.abs(d0) < 1e-7) return { t: t0, x: CV.posAt(sim, ida, t0) };
      const dv = CV.velAt(sim, idb, t0) - CV.velAt(sim, ida, t0);
      if (Math.abs(dv) < EPS) continue;
      const tr = t0 - d0 / dv;
      if (tr > t0 && tr <= t1 + EPS) return { t: tr, x: CV.posAt(sim, ida, tr) };
    }
    return null;
  }

  // When and where two carts actually meet in the simulation (collide or pass), or null.
  CV.meeting = (sim, ida, idb) => {
    const e = sim.events.find((ev) => (ev.type === 'collide' || ev.type === 'pass') &&
      ev.ids.includes(ida) && ev.ids.includes(idb));
    return e ? { t: e.t, x: e.x, type: e.type } : null;
  };

  // The textbook answer: both carts keep their starting velocity forever.
  CV.formula = (scene, a, b) => {
    const same = a.track === b.track;
    const sgn = Math.sign(b.x0 - a.x0) || 1;
    const gap = same ? b.x0 - a.x0 - sgn * scene.cartLength : b.x0 - a.x0;
    const dv = a.v - b.v;
    if (Math.abs(dv) < EPS) return { t: Math.abs(gap) < EPS ? 0 : null, gap, dv, same, sgn };
    const t = gap / dv;
    if (t < -EPS) return { t: null, gap, dv, same, sgn };
    const x = a.x0 + a.v * t + (same ? (sgn * scene.cartLength) / 2 : 0);
    return { t: Math.max(0, t), x, gap, dv, same, sgn };
  };
})();
