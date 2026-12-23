// Gear Simulator — drawing.
(function () {
  'use strict';
  const GS = window.GS;
  const C = GS.consts;
  const TAU = GS.TAU;

  const FILL = ['#c9a24a', '#86aacb'];   // back layer: brass, front layer: steel
  const STROKE = ['#7d6020', '#47698a'];
  const BAD_FILL = '#c4504f';
  const BAD_STROKE = '#ff9a9a';

  function traceGear(ctx, x, y, teeth, angle) {
    const r = GS.pitchRadius(teeth);
    const ra = r + C.MODULE;
    const rf = r - 1.25 * C.MODULE;
    const p = TAU / teeth;
    const profile = [[rf, -0.5], [rf, -0.28], [ra, -0.13], [ra, 0.13], [rf, 0.28]];
    for (let j = 0; j < teeth; j++) {
      const c = angle + j * p;
      for (let i = 0; i < profile.length; i++) {
        const [rr, f] = profile[i];
        const a = c + f * p;
        const px = x + rr * Math.cos(a), py = y + rr * Math.sin(a);
        if (j === 0 && i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    ctx.closePath();

    const hub = Math.max(5, Math.min(12, rf * 0.18));
    ctx.moveTo(x + hub, y);
    ctx.arc(x, y, hub, 0, TAU);
    if (rf > 55) {
      const n = rf > 120 ? 6 : rf > 80 ? 5 : 4;
      const hr = (rf - hub) * 0.26;
      const hd = hub + (rf - hub) * 0.5;
      for (let i = 0; i < n; i++) {
        const a = angle + (i * TAU) / n + p / 2;
        const cx = x + hd * Math.cos(a), cy = y + hd * Math.sin(a);
        ctx.moveTo(cx + hr, cy);
        ctx.arc(cx, cy, hr, 0, TAU);
      }
    }
    return hub;
  }

  function arrowHead(ctx, x, y, ang, size) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - size * Math.cos(ang - 0.45), y - size * Math.sin(ang - 0.45));
    ctx.lineTo(x - size * Math.cos(ang + 0.45), y - size * Math.sin(ang + 0.45));
    ctx.closePath();
    ctx.fill();
  }

  function drawGrid(ctx, x0, y0, x1, y1, z) {
    const minor = 20, major = 100;
    ctx.lineWidth = 1 / z;
    if (minor * z > 7) {
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.beginPath();
      for (let x = Math.floor(x0 / minor) * minor; x < x1; x += minor) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
      for (let y = Math.floor(y0 / minor) * minor; y < y1; y += minor) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath();
    for (let x = Math.floor(x0 / major) * major; x < x1; x += major) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
    for (let y = Math.floor(y0 / major) * major; y < y1; y += major) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
    ctx.stroke();
  }

  function drawFloor(ctx, x0, x1, y1, z) {
    const fy = C.FLOOR_Y;
    if (fy > y1) return;
    ctx.fillStyle = '#1d2129';
    ctx.fillRect(x0, fy, x1 - x0, y1 - fy);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, fy, x1 - x0, Math.min(30, y1 - fy));
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.5 / z;
    ctx.beginPath();
    for (let x = Math.floor(x0 / 16) * 16; x < x1 + 30; x += 16) { ctx.moveTo(x, fy); ctx.lineTo(x - 24, fy + 30); }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#4a5363';
    ctx.lineWidth = 2 / z;
    ctx.beginPath(); ctx.moveTo(x0, fy); ctx.lineTo(x1, fy); ctx.stroke();
  }

  function drawGear(ctx, g, world, ui, z, ghost) {
    const comp = g._comp;
    const bad = ghost ? ghost.invalid : world.overlaps.has(g.id) || (comp && comp.jammed);
    ctx.save();
    if (ghost) ctx.globalAlpha = 0.45;
    ctx.beginPath();
    const hub = traceGear(ctx, g.x, g.y, g.teeth, g.angle);
    ctx.fillStyle = bad ? BAD_FILL : FILL[g.layer];
    ctx.fill('evenodd');
    ctx.lineWidth = 1.2 / z;
    ctx.strokeStyle = bad ? BAD_STROKE : STROKE[g.layer];
    ctx.stroke();

    const sel = ui.selected && ui.selected.type === 'gear' && ui.selected.obj === g;
    if (sel) {
      ctx.lineWidth = 3 / z;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }

    // rotation marker
    const rf = GS.rootRadius(g.teeth);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 3 / z;
    ctx.beginPath();
    ctx.moveTo(g.x + (hub + 2) * Math.cos(g.angle), g.y + (hub + 2) * Math.sin(g.angle));
    ctx.lineTo(g.x + (rf - 3) * Math.cos(g.angle), g.y + (rf - 3) * Math.sin(g.angle));
    ctx.stroke();

    // axle
    ctx.fillStyle = '#2a2f38';
    ctx.beginPath(); ctx.arc(g.x, g.y, Math.max(2.5, hub * 0.45), 0, TAU); ctx.fill();

    if (g.locked) {
      ctx.strokeStyle = '#ff6b6b';
      ctx.lineWidth = 2.5 / z;
      const s = hub * 0.9;
      ctx.beginPath();
      ctx.moveTo(g.x - s, g.y - s); ctx.lineTo(g.x + s, g.y + s);
      ctx.moveTo(g.x + s, g.y - s); ctx.lineTo(g.x - s, g.y + s);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMotor(ctx, g, z) {
    const m = g.motor;
    const rf = GS.rootRadius(g.teeth);
    const R = Math.max(9, Math.min(15, rf * 0.4));
    const active = Math.abs(g.omega) > 0.01;
    ctx.save();
    ctx.fillStyle = '#20262f';
    ctx.strokeStyle = active ? '#5ee08a' : '#3fae66';
    ctx.lineWidth = 2 / z;
    ctx.beginPath(); ctx.arc(g.x, g.y, R, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#5ee08a';
    ctx.font = `bold ${R * 1.05}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('M', g.x, g.y + R * 0.05);

    // direction arrow
    const ar = R + 6;
    const start = -Math.PI * 0.75, sweep = Math.PI * 1.3 * m.dir;
    ctx.strokeStyle = '#5ee08a';
    ctx.lineWidth = 2.5 / z;
    ctx.beginPath();
    ctx.arc(g.x, g.y, ar, start, start + sweep, m.dir < 0);
    ctx.stroke();
    const end = start + sweep;
    const hx = g.x + ar * Math.cos(end), hy = g.y + ar * Math.sin(end);
    arrowHead(ctx, hx, hy, end + (m.dir * Math.PI) / 2, 7);
    ctx.restore();
  }

  function drawBrake(ctx, g, z) {
    const ra = GS.outerRadius(g.teeth);
    const w = 26, h = 12;
    const x = g.x - w / 2, y = g.y - ra - h + 4;
    ctx.save();
    ctx.fillStyle = Math.abs(g.omega) < 1e-3 ? '#e0566b' : '#b84456';
    ctx.strokeStyle = '#ffb3be';
    ctx.lineWidth = 1.2 / z;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, w, h, 3) : ctx.rect(x, y, w, h);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = `bold 9px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BRAKE', g.x, y + h / 2 + 0.5);
    ctx.restore();
  }

  function drawWeight(ctx, w, ui, z) {
    const geo = GS.weightGeom(w);
    if (!geo) return;
    const { x, ropeY, top, s } = geo;
    ctx.save();
    ctx.strokeStyle = '#d9dde3';
    ctx.lineWidth = 1.6 / z;
    ctx.beginPath(); ctx.moveTo(x, ropeY); ctx.lineTo(x, top); ctx.stroke();
    // hook
    ctx.beginPath(); ctx.arc(x, top - 3, 3, 0, TAU); ctx.stroke();

    const grad = ctx.createLinearGradient(x - s / 2, top, x + s / 2, top + s);
    grad.addColorStop(0, '#7b8494');
    grad.addColorStop(1, '#4b5260');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x - s / 2, top, s, s, 4) : ctx.rect(x - s / 2, top, s, s);
    ctx.fill();
    const sel = ui.selected && ui.selected.type === 'weight' && ui.selected.obj === w;
    ctx.lineWidth = (sel ? 3 : 1.2) / z;
    ctx.strokeStyle = sel ? '#fff' : '#2e333c';
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.max(9, s * 0.28)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${+w.mass.toFixed(1)} kg`, x, top + s / 2);
    ctx.restore();
  }

  function drawArrow(ctx, x0, y0, x1, y1, color, z, dashed) {
    const ang = Math.atan2(y1 - y0, x1 - x0);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 3.5 / z;
    if (dashed) ctx.setLineDash([6 / z, 4 / z]);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - 8 * Math.cos(ang), y1 - 8 * Math.sin(ang)); ctx.stroke();
    ctx.setLineDash([]);
    arrowHead(ctx, x1, y1, ang, 13);
    ctx.beginPath(); ctx.arc(x0, y0, 4, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawForce(ctx, f, g, ui, z) {
    const geo = GS.forceGeom(f, g);
    const sel = ui.selected && ui.selected.type === 'force' && ui.selected.obj === f;
    if (sel) drawArrow(ctx, geo.px, geo.py, geo.tx, geo.ty, '#ffffff', z * 0.55);
    drawArrow(ctx, geo.px, geo.py, geo.tx, geo.ty, '#ff7a45', z);
    label(ctx, `${Math.round(geo.mag)} N`, geo.tx + 6, geo.ty - 6, z, '#ffb08a', 'left');
  }

  function label(ctx, text, x, y, z, color, align) {
    ctx.save();
    ctx.font = `600 ${12 / z}px system-ui, sans-serif`;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3 / z;
    ctx.strokeStyle = 'rgba(15,17,21,0.85)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color || '#e8ebf0';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  GS.render = function (ctx, world, cam, ui, W, H, dpr) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#14171c';
    ctx.fillRect(0, 0, W, H);

    const z = cam.zoom;
    ctx.setTransform(dpr * z, 0, 0, dpr * z, -cam.x * z * dpr, -cam.y * z * dpr);
    const x0 = cam.x, y0 = cam.y, x1 = cam.x + W / z, y1 = cam.y + H / z;

    drawGrid(ctx, x0, y0, x1, y1, z);
    drawFloor(ctx, x0, x1, y1, z);

    for (const layer of [0, 1]) {
      for (const g of world.gears) {
        if (g.layer !== layer) continue;
        drawGear(ctx, g, world, ui, z);
        if (g.brake) drawBrake(ctx, g, z);
        if (g.motor) drawMotor(ctx, g, z);
      }
    }

    for (const w of world.weights) drawWeight(ctx, w, ui, z);
    for (const f of world.forces) {
      const g = world.gearById(f.gearId);
      if (g) drawForce(ctx, f, g, ui, z);
    }

    // gear labels
    for (const g of world.gears) {
      const hub = Math.max(5, Math.min(12, GS.rootRadius(g.teeth) * 0.18));
      const off = (g.motor ? 22 : hub + 12) + (g.layer === 1 ? 0 : 0);
      const dy = g.layer === 1 ? -off : off;
      const rpm = (g.omega * 60) / TAU;
      let text = `${g.teeth}T`;
      if (Math.abs(rpm) >= 0.05) text += `  ${rpm > 0 ? '↻' : '↺'} ${Math.abs(rpm).toFixed(1)} rpm`;
      label(ctx, text, g.x, g.y + dy, z);
    }

    if (ui.ghost) {
      const gh = ui.ghost;
      drawGear(ctx, { x: gh.x, y: gh.y, teeth: gh.teeth, layer: gh.layer, angle: 0, omega: 0 }, world, ui, z, gh);
      label(ctx, `${gh.teeth}T${gh.snap === 'axle' ? ' · same axle' : gh.snap === 'mesh' ? ' · meshes' : ''}`,
        gh.x, gh.y - GS.outerRadius(gh.teeth) - 12, z, gh.invalid ? '#ff9a9a' : '#bfe7c8');
    }

    if (ui.forceDrag) {
      const d = ui.forceDrag;
      const len = Math.hypot(d.ex - d.x, d.ey - d.y);
      if (len > 4) {
        drawArrow(ctx, d.x, d.y, d.ex, d.ey, '#ffb08a', z, true);
        label(ctx, `${Math.round(GS.dragToNewtons(len))} N`, d.ex + 8, d.ey - 8, z, '#ffb08a', 'left');
      }
    }
  };
})();
