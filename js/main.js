// Gear Simulator — UI, input and main loop.
(function () {
  'use strict';
  const GS = window.GS;
  const C = GS.consts;
  const TAU = GS.TAU;
  const STORAGE_KEY = 'gear-simulator-scene-v1';

  const $ = (s) => document.querySelector(s);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  const world = new GS.World();
  const canvas = $('#canvas');
  const stage = $('#stage');
  const ctx = canvas.getContext('2d');
  const cam = { x: 0, y: 0, zoom: 1 };
  let W = 0, H = 0, dpr = 1;

  const ui = {
    tool: 'select', selected: null, ghost: null, drag: null, pan: null, forceDrag: null,
    running: true, timeScale: 1,
  };
  const opts = { teeth: 24, motorTorque: 3, motorRpm: 60, motorDir: 1, mass: 5, brakeTorque: 2 };
  let snapshot = null;

  GS.dragToNewtons = (len) => Math.max(1, Math.round(len * 2)); // 2 N per mm dragged

  const TOOL_HINTS = {
    select: 'Drag gears to move them (they snap to mesh). Drag weights up/down to wind the rope. Drag empty space to pan, scroll to zoom.',
    gear: 'Click to place a gear. Drop it next to another gear to mesh, or on its centre to share an axle. [ and ] change size.',
    motor: 'Click a gear to add a motor. Set its torque, speed and direction on the right.',
    force: 'Press on a gear where you want to push, then drag to aim. Longer drag = stronger force.',
    weight: 'Click a gear to hang a weight. Click on its left or right half to choose the side.',
    brake: 'Click a gear to add a friction brake that resists motion.',
    delete: 'Click a gear, force or weight to delete it.',
  };

  // ---------- helpers ----------
  function el(tag, attrs, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const c of children) {
      if (c == null || c === false) continue;
      e.append(c.nodeType ? c : document.createTextNode(c));
    }
    return e;
  }

  function resize() {
    const r = stage.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
  }

  function toWorld(e) {
    const r = canvas.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    return { x: cam.x + sx / cam.zoom, y: cam.y + sy / cam.zoom, sx, sy };
  }

  function fitView() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const g of world.gears) {
      const r = GS.outerRadius(g.teeth);
      x0 = Math.min(x0, g.x - r); x1 = Math.max(x1, g.x + r);
      y0 = Math.min(y0, g.y - r); y1 = Math.max(y1, g.y + r);
    }
    if (!isFinite(x0)) { x0 = 100; x1 = 700; y0 = 150; }
    y1 = Math.max(y1, C.FLOOR_Y + 30);
    const pad = 80;
    const z = clamp(Math.min(W / (x1 - x0 + pad * 2), H / (y1 - y0 + pad * 2)), 0.25, 1.6);
    cam.zoom = z;
    cam.x = (x0 + x1) / 2 - W / (2 * z);
    cam.y = (y0 + y1) / 2 - H / (2 * z);
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, world.serialize()); } catch (_) { /* storage unavailable */ }
  }

  // Call after any edit to the scene.
  function commit() {
    world.rebuild();
    save();
    snapshot = world.serialize();
    renderPanel();
  }

  function select(sel) {
    ui.selected = sel;
    renderPanel();
  }

  function setTool(tool) {
    ui.tool = tool;
    ui.ghost = null;
    document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
    $('#toolHint').textContent = TOOL_HINTS[tool];
    canvas.style.cursor = tool === 'select' ? 'default' : 'crosshair';
    renderPanel();
  }

  function setRunning(on) {
    ui.running = on;
    $('#playBtn').textContent = on ? '⏸ Pause' : '▶ Play';
    $('#playBtn').classList.toggle('primary', !on);
  }

  function loadScene(data) {
    world.load(data);
    ui.selected = null;
    snapshot = world.serialize();
    save();
    renderPanel();
  }

  function loadPreset(i) {
    const p = GS.presets[i];
    if (!p) return;
    world.clear();
    p.build(world);
    world.rebuild();
    loadScene(world.serialize());
    fitView();
  }

  function removeHit(h) {
    if (h.type === 'gear') world.removeGear(h.obj);
    else if (h.type === 'force') world.removeForce(h.obj);
    else if (h.type === 'weight') world.removeWeight(h.obj);
    if (ui.selected && ui.selected.obj === h.obj) ui.selected = null;
    commit();
  }

  function distToSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  }

  function hitTest(p) {
    const tol = 8 / cam.zoom;
    for (const f of world.forces.slice().reverse()) {
      const g = world.gearById(f.gearId);
      if (!g) continue;
      const geo = GS.forceGeom(f, g);
      if (distToSeg(p.x, p.y, geo.px, geo.py, geo.tx, geo.ty) < tol) return { type: 'force', obj: f };
    }
    for (const w of world.weights.slice().reverse()) {
      const geo = GS.weightGeom(w);
      if (geo && Math.abs(p.x - geo.x) <= geo.s / 2 + tol / 2 && p.y >= geo.top - tol && p.y <= geo.top + geo.s) {
        return { type: 'weight', obj: w };
      }
    }
    const gears = world.gears.slice().reverse().sort((a, b) => b.layer - a.layer);
    for (const g of gears) {
      if (Math.hypot(p.x - g.x, p.y - g.y) <= GS.outerRadius(g.teeth)) return { type: 'gear', obj: g };
    }
    return null;
  }

  // ---------- pointer input ----------
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const p = toWorld(e);
    if (e.button === 1 || e.button === 2) {
      ui.pan = { sx: p.sx, sy: p.sy, cx: cam.x, cy: cam.y };
      return;
    }
    const h = hitTest(p);
    const gear = h && h.type === 'gear' ? h.obj : null;

    switch (ui.tool) {
      case 'select':
        if (!h) { select(null); ui.pan = { sx: p.sx, sy: p.sy, cx: cam.x, cy: cam.y }; break; }
        select(h);
        if (h.type === 'gear') {
          const g = h.obj;
          ui.drag = { type: 'gear', obj: g, dx: p.x - g.x, dy: p.y - g.y, ox: g.x, oy: g.y, olayer: g.layer, invalid: false, moved: false };
        } else if (h.type === 'weight') {
          const w = h.obj;
          ui.drag = { type: 'weight', obj: w, dy: p.y - (w._gear.y + w.L) };
        } else if (h.type === 'force') {
          const f = h.obj, g = world.gearById(f.gearId);
          ui.drag = { type: 'force', obj: f, gear: g, dx: p.x - (g.x + f.ox), dy: p.y - (g.y + f.oy) };
        }
        break;

      case 'gear':
        if (ui.ghost && !ui.ghost.invalid) {
          const g = world.addGear(ui.ghost.x, ui.ghost.y, opts.teeth, ui.ghost.layer);
          ui.selected = { type: 'gear', obj: g };
          commit();
          updateGhost(p);
        }
        break;

      case 'motor':
        if (gear) {
          if (!gear.motor) gear.motor = { torque: opts.motorTorque, rpm: opts.motorRpm, dir: opts.motorDir };
          ui.selected = h;
          commit();
        }
        break;

      case 'force':
        if (gear) ui.forceDrag = { gear, x: p.x, y: p.y, ex: p.x, ey: p.y };
        break;

      case 'weight':
        if (gear) {
          const side = p.x >= gear.x ? 1 : -1;
          const w = world.addWeight(gear, side, opts.mass, GS.outerRadius(gear.teeth) + 40);
          ui.selected = { type: 'weight', obj: w };
          commit();
        }
        break;

      case 'brake':
        if (gear) {
          if (!gear.brake) gear.brake = { torque: opts.brakeTorque };
          ui.selected = h;
          commit();
        }
        break;

      case 'delete':
        if (h) removeHit(h);
        break;
    }
  });

  function updateGhost(p) {
    const s = world.snap(p.x, p.y, opts.teeth, null, 0);
    s.teeth = opts.teeth;
    s.invalid = world.overlapsAt(s.x, s.y, opts.teeth, s.layer, null);
    ui.ghost = s;
  }

  canvas.addEventListener('pointermove', (e) => {
    const p = toWorld(e);
    ui.lastPointer = p;
    if (ui.pan) {
      cam.x = ui.pan.cx - (p.sx - ui.pan.sx) / cam.zoom;
      cam.y = ui.pan.cy - (p.sy - ui.pan.sy) / cam.zoom;
      return;
    }
    const d = ui.drag;
    if (d) {
      if (d.type === 'gear') {
        const g = d.obj;
        const s = world.snap(p.x - d.dx, p.y - d.dy, g.teeth, g);
        g.x = s.x; g.y = s.y; g.layer = s.layer;
        d.invalid = world.overlapsAt(g.x, g.y, g.teeth, g.layer, g);
        d.moved = true;
        world.rebuild();
      } else if (d.type === 'weight') {
        const w = d.obj, c = w._gear._comp;
        const target = clamp(p.y - d.dy - w._gear.y, C.ROPE_MIN, world.weightMaxL(w));
        const a = w.side * GS.pitchRadius(w._gear.teeth) * c.k.get(w.gearId);
        if (Math.abs(a) > 1e-9) world.rotateComponent(c, (target - w.L) / a);
        c.omega = 0;
        for (const g of c.members) g.omega = 0;
      } else if (d.type === 'force') {
        const f = d.obj, g = d.gear;
        let ox = p.x - d.dx - g.x, oy = p.y - d.dy - g.y;
        const r = Math.hypot(ox, oy), max = GS.outerRadius(g.teeth);
        if (r > max) { ox *= max / r; oy *= max / r; }
        f.ox = ox; f.oy = oy;
      }
      return;
    }
    if (ui.forceDrag) {
      ui.forceDrag.ex = p.x; ui.forceDrag.ey = p.y;
      return;
    }
    if (ui.tool === 'gear') {
      updateGhost(p);
    } else if (ui.tool === 'select') {
      const h = hitTest(p);
      canvas.style.cursor = !h ? 'default' : h.type === 'weight' ? 'ns-resize' : 'move';
    }
  });

  function endPointer() {
    const d = ui.drag;
    if (d) {
      if (d.type === 'gear') {
        if (d.invalid) {
          d.obj.x = d.ox; d.obj.y = d.oy; d.obj.layer = d.olayer;
          flash('Gears can’t overlap — moved back.');
        }
        if (d.moved) commit(); else world.rebuild();
      } else {
        commit();
      }
      ui.drag = null;
    }
    if (ui.forceDrag) {
      const fd = ui.forceDrag, g = fd.gear;
      let ox = fd.x - g.x, oy = fd.y - g.y;
      let vx = fd.ex - fd.x, vy = fd.ey - fd.y;
      let len = Math.hypot(vx, vy);
      if (len < 5) {
        // a click: push tangentially (clockwise) with 50 N
        const r = Math.hypot(ox, oy);
        if (r < 4) { vx = 0; vy = 1; } else { vx = -oy / r; vy = ox / r; }
        len = 25;
      }
      const n = GS.dragToNewtons(len), m = Math.hypot(vx, vy);
      const f = world.addForce(g, ox, oy, (vx / m) * n, (vy / m) * n);
      ui.forceDrag = null;
      ui.selected = { type: 'force', obj: f };
      commit();
    }
    ui.pan = null;
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', () => { if (!ui.drag) ui.ghost = null; });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = toWorld(e);
    const z = clamp(cam.zoom * Math.exp(-e.deltaY * 0.0015), 0.2, 4);
    cam.x = p.x - p.sx / z;
    cam.y = p.y - p.sy / z;
    cam.zoom = z;
  }, { passive: false });

  // ---------- keyboard ----------
  const KEYS = { v: 'select', 1: 'select', g: 'gear', 2: 'gear', m: 'motor', 3: 'motor', f: 'force', 4: 'force', w: 'weight', 5: 'weight', b: 'brake', 6: 'brake', x: 'delete', 7: 'delete' };
  window.addEventListener('keydown', (e) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey) return;
    const k = e.key.toLowerCase();
    if (KEYS[k]) { setTool(KEYS[k]); return; }
    if (e.key === ' ') { e.preventDefault(); setRunning(!ui.running); return; }
    if (e.key === 'Escape') { setTool('select'); select(null); $('#help').classList.add('hidden'); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && ui.selected) { e.preventDefault(); removeHit(ui.selected); return; }
    if (e.key === '[' || e.key === ']') {
      opts.teeth = clamp(opts.teeth + (e.key === ']' ? 2 : -2), 8, 100);
      if (ui.lastPointer && ui.tool === 'gear') updateGhost(ui.lastPointer);
      renderPanel();
    }
  });

  // ---------- side panel ----------
  let readouts = {};
  let readoutFn = null;

  function numRow(label, value, { min, max, step = 1, unit = '' }, onChange) {
    const input = el('input', { type: 'number', value, min, max, step });
    input.addEventListener('change', () => {
      let v = parseFloat(input.value);
      if (isNaN(v)) { input.value = value; return; }
      v = clamp(v, min, max);
      input.value = v;
      value = v;
      onChange(v);
    });
    return el('label', { class: 'row' }, el('span', { class: 'lbl' }, label),
      el('span', { class: 'field' }, input, unit ? el('span', { class: 'unit' }, unit) : null));
  }

  function rangeRow(label, value, { min, max, step = 1, fmt = (v) => v }, onChange) {
    const out = el('span', { class: 'ro' }, fmt(value));
    const input = el('input', { type: 'range', value, min, max, step });
    input.addEventListener('input', () => { const v = parseFloat(input.value); out.textContent = fmt(v); onChange(v); });
    return el('div', { class: 'row stack' }, el('div', { class: 'row' }, el('span', { class: 'lbl' }, label), out), input);
  }

  function selectRow(label, value, options, onChange) {
    const s = el('select', {}, ...options.map(([v, t]) => {
      const o = el('option', { value: v }, t);
      if (String(v) === String(value)) o.selected = true;
      return o;
    }));
    s.addEventListener('change', () => onChange(s.value));
    return el('label', { class: 'row' }, el('span', { class: 'lbl' }, label), s);
  }

  function checkRow(label, checked, onChange) {
    const c = el('input', { type: 'checkbox' });
    c.checked = checked;
    c.addEventListener('change', () => onChange(c.checked));
    return el('label', { class: 'row' }, el('span', { class: 'lbl' }, label), c);
  }

  function roRow(label, key) {
    const s = el('span', { class: 'ro' }, '–');
    readouts[key] = s;
    return el('div', { class: 'row' }, el('span', { class: 'lbl' }, label), s);
  }

  function section(title, ...children) {
    return el('section', { class: 'card' }, el('h3', {}, title), ...children);
  }

  function button(text, onClick, cls) {
    return el('button', { class: cls || '', onclick: onClick }, text);
  }

  const fmtRpm = (omega) => {
    const rpm = (omega * 60) / TAU;
    if (Math.abs(rpm) < 0.05) return '0 rpm';
    return `${rpm > 0 ? '↻ CW' : '↺ CCW'} ${Math.abs(rpm).toFixed(1)} rpm`;
  };

  function compStatus(c) {
    if (!c) return '';
    if (c.overlap) return '⚠ Overlapping gears';
    if (c.jammed) return '⚠ Jammed (gear loop)';
    if (c.locked) return '🔒 Locked';
    if (c.blocked) return '⛔ Load at its limit';
    if (Math.abs(c.omega) < 1e-6) return Math.abs(c.T) > 1e-9 ? 'Holding (friction/brake)' : 'At rest';
    return 'Turning';
  }

  function toolOptions(root) {
    const t = ui.tool;
    if (t === 'gear') {
      root.append(section('New gear',
        rangeRow('Teeth', opts.teeth, { min: 8, max: 100, step: 1, fmt: (v) => `${v} T · ⌀${v * C.MODULE} mm` }, (v) => {
          opts.teeth = v;
          if (ui.lastPointer) updateGhost(ui.lastPointer);
        })));
    } else if (t === 'motor') {
      root.append(section('New motor',
        numRow('Stall torque', opts.motorTorque, { min: 0.1, max: 200, step: 0.1, unit: 'N·m' }, (v) => (opts.motorTorque = v)),
        numRow('Free speed', opts.motorRpm, { min: 1, max: 600, step: 1, unit: 'rpm' }, (v) => (opts.motorRpm = v)),
        selectRow('Direction', opts.motorDir, [[1, '↻ Clockwise'], [-1, '↺ Counter-clockwise']], (v) => (opts.motorDir = +v))));
    } else if (t === 'weight') {
      root.append(section('New weight',
        numRow('Mass', opts.mass, { min: 0.1, max: 500, step: 0.5, unit: 'kg' }, (v) => (opts.mass = v))));
    } else if (t === 'brake') {
      root.append(section('New brake',
        numRow('Brake torque', opts.brakeTorque, { min: 0.1, max: 200, step: 0.1, unit: 'N·m' }, (v) => (opts.brakeTorque = v))));
    }
  }

  function gearPanel(root, g) {
    const motorBox = el('div');
    const brakeBox = el('div');

    const fillMotor = () => {
      motorBox.innerHTML = '';
      if (g.motor) {
        motorBox.append(
          numRow('Stall torque', g.motor.torque, { min: 0.1, max: 200, step: 0.1, unit: 'N·m' }, (v) => { g.motor.torque = v; save(); }),
          numRow('Free speed', g.motor.rpm, { min: 1, max: 600, step: 1, unit: 'rpm' }, (v) => { g.motor.rpm = v; save(); }),
          selectRow('Direction', g.motor.dir, [[1, '↻ Clockwise'], [-1, '↺ Counter-clockwise']], (v) => { g.motor.dir = +v; save(); }),
          button('Remove motor', () => { g.motor = null; commit(); }, 'small danger'));
      } else {
        motorBox.append(button('+ Add motor', () => {
          g.motor = { torque: opts.motorTorque, rpm: opts.motorRpm, dir: opts.motorDir }; commit();
        }, 'small'));
      }
    };
    const fillBrake = () => {
      brakeBox.innerHTML = '';
      if (g.brake) {
        brakeBox.append(
          numRow('Brake torque', g.brake.torque, { min: 0.1, max: 200, step: 0.1, unit: 'N·m' }, (v) => { g.brake.torque = v; save(); }),
          button('Remove brake', () => { g.brake = null; commit(); }, 'small danger'));
      } else {
        brakeBox.append(button('+ Add brake', () => { g.brake = { torque: opts.brakeTorque }; commit(); }, 'small'));
      }
    };
    fillMotor(); fillBrake();

    root.append(
      section('Gear',
        numRow('Teeth', g.teeth, { min: 6, max: 120, step: 1 }, (v) => {
          // keep it meshed with the gear it was touching, if any
          const partner = world.meshPartner(g);
          g.teeth = v;
          if (partner) {
            const d = Math.hypot(g.x - partner.x, g.y - partner.y) || 1;
            const target = GS.pitchRadius(g.teeth) + GS.pitchRadius(partner.teeth);
            g.x = partner.x + ((g.x - partner.x) / d) * target;
            g.y = partner.y + ((g.y - partner.y) / d) * target;
          }
          commit();
        }),
        selectRow('Layer', g.layer, [[0, 'Back (brass)'], [1, 'Front (steel)']], (v) => { g.layer = +v; commit(); }),
        checkRow('Locked in place', g.locked, (v) => { g.locked = v; commit(); }),
        roRow('Pitch diameter', 'diam'),
        roRow('Speed', 'rpm'),
        roRow('Net torque here', 'torque'),
        roRow('Motor turns per rev', 'ratio'),
        roRow('Status', 'status')),
      section('Motor', motorBox),
      section('Brake', brakeBox),
      button('Delete gear', () => removeHit({ type: 'gear', obj: g }), 'danger wide'));

    readoutFn = () => {
      const c = g._comp;
      const k = c ? c.k.get(g.id) : 1;
      const driver = c && c.members.find((m) => m.motor && m !== g);
      return {
        diam: `${g.teeth * C.MODULE} mm`,
        rpm: fmtRpm(g.omega),
        torque: c ? `${(c.T / k).toFixed(2)} N·m` : '–',
        ratio: driver ? `${Math.abs(c.k.get(driver.id) / k).toFixed(2)} (${Math.sign(c.k.get(driver.id) / k) > 0 ? 'same dir.' : 'opposite'})` : g.motor ? 'this is a motor' : 'no motor',
        status: compStatus(c),
      };
    };
  }

  function forcePanel(root, f) {
    const g = world.gearById(f.gearId);
    const mag = Math.hypot(f.fx, f.fy);
    const ang = Math.round((Math.atan2(-f.fy, f.fx) * 180) / Math.PI);
    const setVec = (m, aDeg) => {
      const a = (aDeg * Math.PI) / 180;
      f.fx = m * Math.cos(a); f.fy = -m * Math.sin(a);
      save();
    };
    let curMag = mag, curAng = ang;
    root.append(
      section('Force',
        numRow('Strength', Math.round(mag), { min: 1, max: 5000, step: 1, unit: 'N' }, (v) => { curMag = v; setVec(curMag, curAng); }),
        numRow('Direction', ang, { min: -180, max: 180, step: 5, unit: '°' }, (v) => { curAng = v; setVec(curMag, curAng); }),
        el('p', { class: 'note' }, '0° points right, 90° points up. Drag the arrow to move where it pushes.'),
        roRow('Torque on gear', 'torque'),
        roRow('Gear speed', 'rpm')),
      button('Delete force', () => removeHit({ type: 'force', obj: f }), 'danger wide'));
    readoutFn = () => {
      const t = (f.ox * f.fy - f.oy * f.fx) * C.PX;
      return { torque: `${Math.abs(t).toFixed(2)} N·m ${t > 1e-9 ? '↻' : t < -1e-9 ? '↺' : ''}`, rpm: g ? fmtRpm(g.omega) : '–' };
    };
  }

  function weightPanel(root, w) {
    root.append(
      section('Weight',
        numRow('Mass', w.mass, { min: 0.1, max: 500, step: 0.5, unit: 'kg' }, (v) => { w.mass = v; commit(); }),
        selectRow('Hangs from', w.side, [[-1, 'Left side'], [1, 'Right side']], (v) => { w.side = +v; commit(); }),
        roRow('Weight force', 'force'),
        roRow('Torque on gear', 'torque'),
        roRow('Height above floor', 'height'),
        roRow('Speed', 'speed'),
        roRow('Status', 'status')),
      button('Delete weight', () => removeHit({ type: 'weight', obj: w }), 'danger wide'));
    readoutFn = () => {
      const g = w._gear;
      if (!g) return {};
      const s = GS.weightSize(w.mass);
      const h = (C.FLOOR_Y - (g.y + w.L + s)) * C.PX;
      const t = w.mass * world.gravity * GS.pitchRadius(g.teeth) * C.PX;
      return {
        force: `${(w.mass * world.gravity).toFixed(1)} N`,
        torque: `${t.toFixed(2)} N·m ${w.side > 0 ? '↻' : '↺'}`,
        height: `${Math.max(0, h).toFixed(3)} m`,
        speed: Math.abs(w.vel) < 1e-4 ? '0 m/s' : `${w.vel > 0 ? '▲ up' : '▼ down'} ${Math.abs(w.vel).toFixed(3)} m/s`,
        status: compStatus(g._comp),
      };
    };
  }

  function scenePanel(root) {
    root.append(
      section('Scene',
        selectRow('Gravity', world.gravity, [[9.81, 'Earth (9.81)'], [3.71, 'Mars (3.71)'], [1.62, 'Moon (1.62)'], [0, 'None (0)']],
          (v) => { world.gravity = +v; save(); }),
        rangeRow('Bearing friction', world.friction, { min: 0, max: 0.05, step: 0.001, fmt: (v) => `${v.toFixed(3)} N·m·s` },
          (v) => { world.friction = v; save(); }),
        roRow('Gears', 'gears'),
        roRow('Sim time', 'time'),
        button('Fit view', fitView, 'small')),
      section('How it works',
        el('p', { class: 'note' }, 'All gears use the same tooth size, so any two can mesh. Meshed gears spin in opposite directions; the speed ratio is the tooth ratio, and torque scales the other way.'),
        el('p', { class: 'note' }, 'Stack a small gear on a big gear’s axle (drop it on the centre) to build a compound train. Front and back layers only mesh with their own layer.'),
        el('p', { class: 'note' }, 'Click a gear to see its speed and the net torque on it.')));
    readoutFn = () => ({ gears: String(world.gears.length), time: `${world.time.toFixed(1)} s` });
  }

  function renderPanel() {
    const root = $('#panel');
    root.innerHTML = '';
    readouts = {};
    readoutFn = null;
    toolOptions(root);
    const sel = ui.selected;
    if (sel && sel.type === 'gear' && world.gears.includes(sel.obj)) gearPanel(root, sel.obj);
    else if (sel && sel.type === 'force' && world.forces.includes(sel.obj)) forcePanel(root, sel.obj);
    else if (sel && sel.type === 'weight' && world.weights.includes(sel.obj)) weightPanel(root, sel.obj);
    else { ui.selected = null; scenePanel(root); }
  }

  function updateReadouts() {
    if (!readoutFn) return;
    const vals = readoutFn();
    for (const k in vals) {
      const e = readouts[k];
      if (e && e.textContent !== vals[k]) e.textContent = vals[k];
    }
  }

  // ---------- HUD ----------
  let lastHud = '';
  let flashMsg = null, flashUntil = 0;
  function flash(msg) { flashMsg = msg; flashUntil = performance.now() + 2500; }

  function updateHud() {
    const msgs = [];
    const cs = world.components;
    if (cs.some((c) => c.overlap)) msgs.push(['warn', 'Some gears overlap (shown in red) and can’t turn.']);
    if (cs.some((c) => c.jammed && !c.overlap)) msgs.push(['warn', 'Jammed: a loop of meshed gears is trying to spin both ways at once (red).']);
    if (cs.some((c) => c.locked)) msgs.push(['info', 'A locked gear is holding its train still.']);
    if (cs.some((c) => c.blocked)) msgs.push(['info', 'A weight reached the floor or the top of its rope.']);
    if (flashMsg && performance.now() < flashUntil) msgs.push(['warn', flashMsg]);
    if (!world.gears.length) msgs.push(['info', 'Pick the Gear tool (G) and click to place your first gear, or load a preset.']);
    const html = msgs.map(([cls, m]) => `<div class="hud-msg ${cls}">${m}</div>`).join('');
    if (html !== lastHud) { $('#hud').innerHTML = html; lastHud = html; }
  }

  // ---------- top bar ----------
  const presetSel = $('#presetSelect');
  GS.presets.forEach((p, i) => presetSel.append(el('option', { value: i }, p.name)));
  presetSel.addEventListener('change', () => {
    if (presetSel.value !== '') loadPreset(+presetSel.value);
    presetSel.value = '';
  });
  $('#playBtn').addEventListener('click', () => setRunning(!ui.running));
  $('#resetBtn').addEventListener('click', () => { if (snapshot) { world.load(snapshot); world.time = 0; renderPanel(); } });
  $('#clearBtn').addEventListener('click', () => {
    if (world.gears.length && !confirm('Remove everything from the scene?')) return;
    world.clear(); loadScene(world.serialize());
  });
  $('#timeScale').addEventListener('change', (e) => (ui.timeScale = +e.target.value));
  $('#helpBtn').addEventListener('click', () => $('#help').classList.toggle('hidden'));
  $('#help').addEventListener('click', (e) => { if (e.target.id === 'help' || e.target.dataset.close) $('#help').classList.add('hidden'); });
  document.querySelectorAll('.tool').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

  // ---------- main loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    if (ui.running) {
      const steps = 10, h = (dt * ui.timeScale) / steps;
      for (let i = 0; i < steps; i++) world.step(h);
    }
    GS.render(ctx, world, cam, ui, W, H, dpr);
    updateReadouts();
    updateHud();
    requestAnimationFrame(frame);
  }

  // ---------- start ----------
  window.addEventListener('resize', resize);
  resize();
  let loaded = false;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) { loadScene(saved); loaded = true; }
  } catch (_) { /* ignore bad saves */ }
  if (!loaded) loadPreset(0);
  fitView();
  setTool('select');
  setRunning(true);
  requestAnimationFrame(frame);
})();
