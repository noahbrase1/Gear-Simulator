// Homepage: builds the simulation cards from window.SIMULATIONS.
(function () {
  'use strict';
  const sims = window.SIMULATIONS || [];
  const grid = document.getElementById('grid');
  const filters = document.getElementById('filters');
  const SVG = 'http://www.w3.org/2000/svg';
  const TAU = Math.PI * 2;
  const animated = [];

  // ---------- card artwork ----------
  function gearPath(teeth, module) {
    const r = (teeth * module) / 2, ra = r + module, rf = r - 1.25 * module, p = TAU / teeth;
    const prof = [[rf, -0.5], [rf, -0.28], [ra, -0.13], [ra, 0.13], [rf, 0.28]];
    let d = '';
    for (let j = 0; j < teeth; j++) {
      for (let i = 0; i < prof.length; i++) {
        const [rr, f] = prof[i];
        const a = j * p + f * p;
        d += (j || i ? 'L' : 'M') + (rr * Math.cos(a)).toFixed(2) + ' ' + (rr * Math.sin(a)).toFixed(2);
      }
    }
    const hub = Math.max(3, rf * 0.22);
    return d + `Z M${hub} 0 A${hub} ${hub} 0 1 0 ${-hub} 0 A${hub} ${hub} 0 1 0 ${hub} 0Z`;
  }

  const ART = {
    gears(svg) {
      const m = 6;
      const specs = [
        { teeth: 12, x: 70, fill: '#86aacb' },
        { teeth: 24, x: 70 + 18 * m, fill: '#c9a24a' },
        { teeth: 16, x: 70 + 18 * m + 20 * m, fill: '#86aacb' },
      ];
      const y = 95;
      // Each gear sits to the right of the previous one. Its start angle puts its
      // teeth in the previous gear's gaps (same rule as the simulator).
      let k = 1, prevAngle = 0;
      const parts = specs.map((s, i) => {
        let angle = 0;
        if (i > 0) {
          const nA = specs[i - 1].teeth;
          const fA = (((-prevAngle * nA) / TAU) % 1 + 1) % 1;
          angle = Math.PI - (TAU / s.teeth) * (0.5 - fA);
          k = (-k * nA) / s.teeth;
        }
        prevAngle = angle;
        const g = document.createElementNS(SVG, 'path');
        g.setAttribute('d', gearPath(s.teeth, m));
        g.setAttribute('fill', s.fill);
        g.setAttribute('fill-rule', 'evenodd');
        svg.appendChild(g);
        return { g, x: s.x, k, offset: (angle * 180) / Math.PI };
      });
      // weight hanging from the last gear
      const last = specs[2];
      const rope = document.createElementNS(SVG, 'line');
      const rx = last.x + (last.teeth * m) / 2;
      rope.setAttribute('x1', rx); rope.setAttribute('x2', rx);
      rope.setAttribute('y1', y); rope.setAttribute('stroke', '#d9dde3'); rope.setAttribute('stroke-width', 1.5);
      const box = document.createElementNS(SVG, 'rect');
      box.setAttribute('width', 26); box.setAttribute('height', 26); box.setAttribute('rx', 4);
      box.setAttribute('x', rx - 13); box.setAttribute('fill', '#5f6776');
      svg.append(rope, box);

      // The train swings back and forth; the rope unwinds by r·θ of the last gear.
      const rLast = (last.teeth * m) / 2, kLast = parts[2].k;
      animated.push((t) => {
        const a = 0.8 * Math.sin(t * 0.8);
        parts.forEach((p) => {
          p.g.setAttribute('transform', `translate(${p.x} ${y}) rotate(${(a * p.k * 180) / Math.PI + p.offset})`);
        });
        const L = 82 + rLast * kLast * a;
        rope.setAttribute('y2', y + L);
        box.setAttribute('y', y + L);
      });
    },
  };

  // ---------- cards ----------
  function card(sim) {
    const a = document.createElement('a');
    a.className = 'card';
    a.href = sim.href;
    a.dataset.subject = sim.subject;

    const art = document.createElement('div');
    art.className = 'art';
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 400 240');
    svg.setAttribute('aria-hidden', 'true');
    art.appendChild(svg);
    if (ART[sim.art]) ART[sim.art](svg);

    const body = document.createElement('div');
    body.className = 'body';
    body.innerHTML = `
      <div class="subject"></div>
      <h3></h3>
      <p></p>
      <ul class="tags"></ul>
      <span class="open">Open simulation →</span>`;
    body.querySelector('.subject').textContent = sim.subject;
    body.querySelector('h3').textContent = sim.title;
    body.querySelector('p').textContent = sim.description;
    const tags = body.querySelector('.tags');
    for (const t of sim.tags || []) {
      const li = document.createElement('li');
      li.textContent = t;
      tags.appendChild(li);
    }
    a.append(art, body);
    return a;
  }

  function comingSoon() {
    const d = document.createElement('div');
    d.className = 'card soon';
    d.innerHTML = '<div class="soon-inner"><span class="plus">+</span><h3>More on the way</h3><p>New simulations are being built.</p></div>';
    return d;
  }

  function render(subject) {
    grid.innerHTML = '';
    for (const s of sims) if (!subject || s.subject === subject) grid.appendChild(card(s));
    if (!subject) grid.appendChild(comingSoon());
  }

  // subject filters (only when there's more than one subject)
  const subjects = [...new Set(sims.map((s) => s.subject))];
  if (subjects.length > 1) {
    const make = (label, value) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.setAttribute('role', 'tab');
      b.addEventListener('click', () => {
        filters.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
        animated.length = 0;
        render(value);
      });
      return b;
    };
    const all = make('All', null);
    all.classList.add('active');
    filters.appendChild(all);
    subjects.forEach((s) => filters.appendChild(make(s, s)));
  }

  render(null);

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function tick(now) {
    const t = reduce ? 0 : now / 1000;
    animated.forEach((f) => f(t));
    if (!reduce) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
