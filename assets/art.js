// Animated artwork for class cards and class page headers.
(function () {
  'use strict';
  const SVG = 'http://www.w3.org/2000/svg';
  const TAU = Math.PI * 2;
  const frames = [];

  function node(tag, attrs, parent) {
    const e = document.createElementNS(SVG, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  const ART = {
    // A projectile following its parabola, with its velocity vector.
    'physics-1'(svg, color) {
      // x = x0 + vx·t,  y = y0 − vy·t + ½·g·t²   (px and seconds; y points down)
      const x0 = 70, y0 = 200, vx = 110, vy = 190, g = 170;
      const flight = (2 * vy) / g;
      const pos = (t) => ({ x: x0 + vx * t, y: y0 - vy * t + 0.5 * g * t * t });
      let d = '';
      for (let i = 0; i <= 60; i++) {
        const p = pos((flight * i) / 60);
        d += (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1);
      }
      node('line', { x1: 30, y1: y0 + 9, x2: 370, y2: y0 + 9, stroke: '#3b4350', 'stroke-width': 2 }, svg);
      node('path', { d, fill: 'none', stroke: color, 'stroke-opacity': 0.35, 'stroke-width': 2, 'stroke-dasharray': '5 6' }, svg);
      const arrow = node('line', { stroke: '#ff7a45', 'stroke-width': 2.5, 'stroke-linecap': 'round' }, svg);
      const ball = node('circle', { r: 9, fill: color }, svg);
      frames.push((t) => {
        const tt = t % (flight + 0.8);
        const s = Math.min(tt, flight);
        const p = pos(s);
        ball.setAttribute('cx', p.x);
        ball.setAttribute('cy', p.y);
        arrow.setAttribute('x1', p.x); arrow.setAttribute('y1', p.y);
        arrow.setAttribute('x2', p.x + vx * 0.25); arrow.setAttribute('y2', p.y + (-vy + g * s) * 0.25);
        arrow.setAttribute('opacity', tt > flight ? 0 : 1);
      });
    },

    // An atom: nucleus with electrons on three tilted orbits.
    chemistry(svg, color) {
      const cx = 200, cy = 118;
      const orbits = [0, 60, 120].map((rot, i) => {
        const grp = node('g', { transform: `translate(${cx} ${cy}) rotate(${rot})` }, svg);
        node('ellipse', { rx: 120, ry: 38, fill: 'none', stroke: color, 'stroke-opacity': 0.35, 'stroke-width': 1.8 }, grp);
        const e = node('circle', { r: 6, fill: color }, grp);
        return { e, speed: 1.1 + i * 0.25, phase: i * 2.1 };
      });
      const nuc = node('g', { transform: `translate(${cx} ${cy})` }, svg);
      [[-6, -5, '#e0566b'], [6, -4, '#86aacb'], [0, 6, '#e0566b'], [-7, 6, '#86aacb'], [7, 6, '#e0566b']].forEach(([x, y, f]) =>
        node('circle', { cx: x, cy: y, r: 7, fill: f }, nuc));
      frames.push((t) => {
        orbits.forEach((o) => {
          const a = o.phase + t * o.speed;
          o.e.setAttribute('cx', 120 * Math.cos(a));
          o.e.setAttribute('cy', 38 * Math.sin(a));
        });
      });
    },
  };

  // Draw the artwork for a class into a container element.
  window.drawClassArt = function (container, cls) {
    const svg = node('svg', { viewBox: '0 0 400 236', 'aria-hidden': 'true' });
    container.appendChild(svg);
    if (ART[cls.id]) ART[cls.id](svg, cls.color);
  };

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function tick(now) {
    const t = reduce ? 0.6 : now / 1000;
    frames.forEach((f) => f(t));
    if (!reduce) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
