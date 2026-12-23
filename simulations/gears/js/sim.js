// Gear Simulator — model and physics.
// World units are millimetres (1 unit = 1 mm). Physics runs in SI units.
(function () {
  'use strict';
  const GS = (window.GS = window.GS || {});
  const TAU = Math.PI * 2;

  const C = (GS.consts = {
    MODULE: 6,         // pitch diameter (mm) per tooth — all gears share it so any two can mesh
    PX: 0.001,         // metres per world unit
    DENSITY: 7850,     // steel, kg/m^3
    THICKNESS: 0.012,  // gear face width, m
    MESH_TOL: 1.5,     // how exact the centre distance must be for gears to mesh (mm)
    AXLE_TOL: 1,       // centres closer than this share an axle
    SNAP_DIST: 18,     // snapping range while dragging (mm)
    ROPE_MIN: 20,      // shortest rope a weight can hang from (mm)
    FLOOR_Y: 620,      // world y of the floor
    MAX_OMEGA: 80,     // speed cap per gear, rad/s (~760 rpm)
  });

  GS.TAU = TAU;
  GS.pitchRadius = (t) => (t * C.MODULE) / 2;
  GS.outerRadius = (t) => (t * C.MODULE) / 2 + C.MODULE;
  GS.rootRadius = (t) => (t * C.MODULE) / 2 - 1.25 * C.MODULE;
  GS.weightSize = (m) => 18 + 8 * Math.sqrt(Math.max(0, m));
  GS.gearMass = (t) => {
    const r = GS.pitchRadius(t) * C.PX;
    return C.DENSITY * Math.PI * r * r * C.THICKNESS * 0.7; // 0.7: lightening holes
  };
  GS.gearInertia = (t) => {
    const r = GS.pitchRadius(t) * C.PX;
    return 0.5 * GS.gearMass(t) * r * r;
  };

  GS.forceGeom = (f, g) => {
    const px = g.x + f.ox, py = g.y + f.oy;
    const mag = Math.hypot(f.fx, f.fy) || 1;
    const len = 22 + 4.5 * Math.sqrt(mag);
    return { px, py, tx: px + (f.fx / mag) * len, ty: py + (f.fy / mag) * len, mag };
  };

  GS.weightGeom = (w) => {
    const g = w._gear;
    if (!g) return null;
    const r = GS.pitchRadius(g.teeth);
    return { x: g.x + w.side * r, ropeY: g.y, top: g.y + w.L, s: GS.weightSize(w.mass) };
  };

  const frac = (v) => v - Math.floor(v);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  class World {
    constructor() { this.clear(); }

    clear() {
      this.gears = [];
      this.forces = [];
      this.weights = [];
      this.nextId = 1;
      this.friction = 0.002; // viscous bearing friction per gear, N·m·s
      this.gravity = 9.81;
      this.time = 0;
      this.components = [];
      this.overlaps = new Set();
    }

    newId() { return this.nextId++; }
    gearById(id) { return this.gears.find((g) => g.id === id); }

    addGear(x, y, teeth, layer = 0) {
      const g = { id: this.newId(), x, y, teeth, layer, angle: 0, omega: 0, locked: false, motor: null, brake: null };
      this.gears.push(g);
      return g;
    }

    addForce(gear, ox, oy, fx, fy) {
      const f = { id: this.newId(), gearId: gear.id, ox, oy, fx, fy };
      this.forces.push(f);
      return f;
    }

    addWeight(gear, side, mass, L) {
      const w = { id: this.newId(), gearId: gear.id, side, mass, L, vel: 0, _gear: gear };
      this.weights.push(w);
      this.clampWeight(w);
      return w;
    }

    removeGear(g) {
      this.gears = this.gears.filter((o) => o !== g);
      this.forces = this.forces.filter((f) => f.gearId !== g.id);
      this.weights = this.weights.filter((w) => w.gearId !== g.id);
    }
    removeForce(f) { this.forces = this.forces.filter((o) => o !== f); }
    removeWeight(w) { this.weights = this.weights.filter((o) => o !== w); }

    weightMaxL(w) {
      return C.FLOOR_Y - GS.weightSize(w.mass) - w._gear.y;
    }
    clampWeight(w) {
      if (!w._gear) return;
      w.L = Math.max(C.ROPE_MIN, Math.min(w.L, this.weightMaxL(w)));
    }

    // Where a gear of `teeth` dropped at (x, y) should snap to: onto another gear's
    // axle (compound gear) or onto the rim of a gear so their teeth mesh.
    snap(x, y, teeth, self, defaultLayer = 0) {
      const r = GS.pitchRadius(teeth);
      for (const o of this.gears) {
        if (o === self) continue;
        const d = Math.hypot(x - o.x, y - o.y);
        if (d < Math.min(16, GS.pitchRadius(o.teeth) * 0.5)) {
          return { x: o.x, y: o.y, layer: o.layer === 0 ? 1 : 0, snap: 'axle', target: o };
        }
      }
      let best = null, bestErr = C.SNAP_DIST;
      for (const o of this.gears) {
        if (o === self) continue;
        const d = Math.hypot(x - o.x, y - o.y);
        if (d < 1e-6) continue;
        const target = r + GS.pitchRadius(o.teeth);
        const err = Math.abs(d - target);
        if (err < bestErr) { bestErr = err; best = { o, d, target }; }
      }
      if (best) {
        const { o, d, target } = best;
        return {
          x: o.x + ((x - o.x) / d) * target,
          y: o.y + ((y - o.y) / d) * target,
          layer: o.layer, snap: 'mesh', target: o,
        };
      }
      return { x, y, layer: self ? self.layer : defaultLayer, snap: null };
    }

    // True if a gear there would collide with another gear on its layer.
    overlapsAt(x, y, teeth, layer, self) {
      const r = GS.pitchRadius(teeth);
      let onAxle = 0;
      for (const o of this.gears) {
        if (o === self) continue;
        const d = Math.hypot(o.x - x, o.y - y);
        if (d < C.AXLE_TOL) {
          if (o.layer === layer || ++onAxle > 1) return true;
          continue;
        }
        if (o.layer !== layer) continue;
        if (d < r + GS.pitchRadius(o.teeth) - C.MESH_TOL) return true;
      }
      return false;
    }

    // The gear `self` meshes with on its layer, if any.
    meshPartner(self) {
      const r = GS.pitchRadius(self.teeth);
      for (const o of this.gears) {
        if (o === self || o.layer !== self.layer) continue;
        const d = Math.hypot(o.x - self.x, o.y - self.y);
        if (d > C.AXLE_TOL && Math.abs(d - r - GS.pitchRadius(o.teeth)) <= C.MESH_TOL) return o;
      }
      return null;
    }

    // Rebuild connectivity: which gears mesh or share an axle, the speed ratio of
    // every gear in a connected train, and whether that train is jammed.
    rebuild() {
      const gs = this.gears;
      const adj = new Map(gs.map((g) => [g.id, []]));
      this.overlaps = new Set();

      for (let i = 0; i < gs.length; i++) {
        for (let j = i + 1; j < gs.length; j++) {
          const a = gs[i], b = gs[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < C.AXLE_TOL) {
            if (a.layer !== b.layer) {
              adj.get(a.id).push({ other: b, type: 'axle' });
              adj.get(b.id).push({ other: a, type: 'axle' });
            } else {
              this.overlaps.add(a.id); this.overlaps.add(b.id);
            }
          } else if (a.layer === b.layer) {
            const diff = d - GS.pitchRadius(a.teeth) - GS.pitchRadius(b.teeth);
            if (Math.abs(diff) <= C.MESH_TOL) {
              adj.get(a.id).push({ other: b, type: 'mesh' });
              adj.get(b.id).push({ other: a, type: 'mesh' });
            } else if (diff < -C.MESH_TOL) {
              this.overlaps.add(a.id); this.overlaps.add(b.id);
            }
          }
        }
      }

      const byGear = new Map(gs.map((g) => [g.id, g]));
      for (const w of this.weights) {
        w._gear = byGear.get(w.gearId) || null;
        this.clampWeight(w);
      }

      this.components = [];
      const seen = new Set();
      for (const root of gs) {
        if (seen.has(root.id)) continue;
        const c = {
          members: [], k: new Map(), forces: [], weights: [],
          jammed: false, overlap: false, locked: false, blocked: false,
          omega: root.omega || 0, I: 0, T: 0, B: 0, D: 0,
        };
        c.k.set(root.id, 1);
        seen.add(root.id);
        const queue = [root];
        while (queue.length) {
          const g = queue.shift();
          c.members.push(g);
          g._comp = c;
          if (g.locked) c.locked = true;
          if (this.overlaps.has(g.id)) c.overlap = true;
          const kg = c.k.get(g.id);
          for (const e of adj.get(g.id)) {
            const o = e.other;
            const ko = e.type === 'axle' ? kg : (-kg * g.teeth) / o.teeth;
            if (c.k.has(o.id)) {
              if (Math.abs(c.k.get(o.id) - ko) > 1e-6 * Math.max(1, Math.abs(ko))) c.jammed = true;
            } else {
              c.k.set(o.id, ko);
              seen.add(o.id);
              queue.push(o);
              if (e.type === 'mesh') alignMesh(g, o);
            }
          }
        }
        if (c.overlap) c.jammed = true;
        if (c.jammed || c.locked) c.omega = 0;
        this.components.push(c);
      }

      for (const f of this.forces) {
        const g = byGear.get(f.gearId);
        if (g) g._comp.forces.push(f);
      }
      for (const w of this.weights) {
        if (w._gear) w._gear._comp.weights.push(w);
      }
    }

    // Turn a whole train by dth (radians of its reference gear) without physics,
    // e.g. when the user drags a weight. Stops at rope limits.
    rotateComponent(c, dth) {
      if (!c || c.jammed || c.locked) return;
      for (const w of c.weights) {
        const a = w.side * GS.pitchRadius(w._gear.teeth) * c.k.get(w.gearId);
        if (Math.abs(a) < 1e-9) continue;
        let lo = (C.ROPE_MIN - w.L) / a, hi = (this.weightMaxL(w) - w.L) / a;
        if (lo > hi) [lo, hi] = [hi, lo];
        dth = clamp(dth, Math.min(lo, 0), Math.max(hi, 0));
      }
      for (const g of c.members) g.angle += c.k.get(g.id) * dth;
      for (const w of c.weights) {
        w.L += w.side * GS.pitchRadius(w._gear.teeth) * c.k.get(w.gearId) * dth;
      }
    }

    // Advance the simulation. Each connected train has one degree of freedom, so
    // every torque and inertia is referred to its reference gear (k = 1):
    //   I_eff = Σ I_i k_i² + Σ m (r k)²,   T_eff = Σ T_i k_i
    step(dt) {
      this.time += dt;
      const g0 = this.gravity;
      for (const c of this.components) {
        if (c.jammed || c.locked) {
          for (const g of c.members) g.omega = 0;
          for (const w of c.weights) w.vel = 0;
          c.omega = 0; c.blocked = false;
          continue;
        }
        let I = 0, T = 0, B = 0, D = 0, maxK = 0;
        for (const g of c.members) {
          const k = c.k.get(g.id);
          maxK = Math.max(maxK, Math.abs(k));
          I += GS.gearInertia(g.teeth) * k * k;
          D += this.friction * k * k;
          B += 0.002 * Math.abs(k); // a little static bearing friction
          if (g.motor) {
            // DC-motor curve: full torque at standstill, zero at free speed
            const m = g.motor;
            const wf = (Math.max(1, m.rpm) * TAU) / 60;
            T += k * m.dir * m.torque;
            D += (k * k * m.torque) / wf;
          }
          if (g.brake) B += Math.abs(k) * g.brake.torque;
        }
        for (const f of c.forces) {
          const k = c.k.get(f.gearId);
          T += k * (f.ox * f.fy - f.oy * f.fx) * C.PX; // r × F (y points down, + = clockwise)
        }
        for (const w of c.weights) {
          const k = c.k.get(w.gearId);
          const r = GS.pitchRadius(w._gear.teeth) * C.PX;
          I += w.mass * r * r * k * k;
          T += k * w.side * w.mass * g0 * r;
        }
        c.I = I; c.T = T; c.B = B; c.D = D;

        // Semi-implicit integration: damping is handled implicitly so stiff motors stay stable.
        const w0 = c.omega;
        let w1;
        if (Math.abs(w0) < 1e-6) {
          w1 = Math.abs(T) <= B ? 0 : (w0 + (dt * (T - Math.sign(T) * B)) / I) / (1 + (dt * D) / I);
        } else {
          w1 = (w0 + (dt * (T - Math.sign(w0) * B)) / I) / (1 + (dt * D) / I);
          if (Math.sign(w1) !== Math.sign(w0) && Math.abs(T) <= B) w1 = 0;
        }
        const cap = C.MAX_OMEGA / Math.max(maxK, 1e-9);
        w1 = clamp(w1, -cap, cap);

        // Weights stop at the floor and at the top of their rope.
        let blocked = false;
        for (const w of c.weights) {
          const dL = w.side * GS.pitchRadius(w._gear.teeth) * c.k.get(w.gearId) * w1 * dt;
          const L1 = w.L + dL;
          if ((dL < 0 && L1 < C.ROPE_MIN) || (dL > 0 && L1 > this.weightMaxL(w))) blocked = true;
        }
        if (blocked) w1 = 0;
        c.blocked = blocked;
        c.omega = w1;

        for (const g of c.members) {
          g.omega = c.k.get(g.id) * w1;
          g.angle = (g.angle + g.omega * dt) % TAU;
        }
        for (const w of c.weights) {
          const v = w.side * GS.pitchRadius(w._gear.teeth) * c.k.get(w.gearId) * w1; // mm/s, + = down
          w.L += v * dt;
          w.vel = -v * C.PX; // m/s, + = up
        }
      }
    }

    serialize() {
      return JSON.stringify({
        v: 1,
        nextId: this.nextId,
        friction: this.friction,
        gravity: this.gravity,
        gears: this.gears.map((g) => ({
          id: g.id, x: g.x, y: g.y, teeth: g.teeth, layer: g.layer, angle: g.angle, locked: g.locked,
          motor: g.motor && { ...g.motor }, brake: g.brake && { ...g.brake },
        })),
        forces: this.forces.map((f) => ({ id: f.id, gearId: f.gearId, ox: f.ox, oy: f.oy, fx: f.fx, fy: f.fy })),
        weights: this.weights.map((w) => ({ id: w.id, gearId: w.gearId, side: w.side, mass: w.mass, L: w.L })),
      });
    }

    load(json) {
      const d = typeof json === 'string' ? JSON.parse(json) : json;
      this.clear();
      this.nextId = d.nextId || 1;
      this.friction = d.friction ?? this.friction;
      this.gravity = d.gravity ?? this.gravity;
      this.gears = (d.gears || []).map((g) => ({ ...g, omega: 0 }));
      this.forces = (d.forces || []).map((f) => ({ ...f }));
      this.weights = (d.weights || []).map((w) => ({ ...w, vel: 0 }));
      this.rebuild();
    }
  }

  // Rotate gear b so its teeth sit in a's gaps. Tooth phases of meshing gears must
  // add up to half a tooth at the contact point; pick the solution nearest b's angle.
  function alignMesh(a, b) {
    const beta = Math.atan2(b.y - a.y, b.x - a.x);
    const fA = frac(((beta - a.angle) * a.teeth) / TAU);
    const pb = TAU / b.teeth;
    let target = beta + Math.PI - pb * (0.5 - fA);
    target += Math.round((b.angle - target) / pb) * pb;
    b.angle = target;
  }

  GS.World = World;
})();
