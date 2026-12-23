// Gear Simulator — example scenes.
(function () {
  'use strict';
  const GS = window.GS;
  const R = (t) => GS.pitchRadius(t);

  function motor(g, torque, rpm, dir) { g.motor = { torque, rpm, dir }; return g; }

  GS.presets = [
    {
      name: 'Lift a weight (4:1 reduction)',
      build(w) {
        const a = motor(w.addGear(260, 220, 12), 3, 30, 1);
        const b = w.addGear(a.x + R(12) + R(48), 220, 48);
        w.addWeight(b, 1, 6, 300);
      },
    },
    {
      name: 'Two gears',
      build(w) {
        const a = motor(w.addGear(300, 280, 20), 2, 30, 1);
        w.addGear(a.x + R(20) + R(40), 280, 40);
      },
    },
    {
      name: 'Compound train (9:1)',
      build(w) {
        const a = motor(w.addGear(220, 220, 12), 4, 120, 1);
        const b = w.addGear(a.x + R(12) + R(36), 220, 36);
        const c = w.addGear(b.x, 220, 12, 1);
        const d = w.addGear(c.x + R(12) + R(36), 220, 36, 1);
        w.addWeight(d, -1, 30, 280);
      },
    },
    {
      name: 'Speed-up train',
      build(w) {
        const a = motor(w.addGear(300, 300, 60), 5, 15, 1);
        const b = w.addGear(a.x + R(60) + R(15), 300, 15);
        w.addGear(b.x + R(15) + R(30), 300, 30);
      },
    },
    {
      name: 'Tug of war (two motors)',
      build(w) {
        motor(w.addGear(300, 280, 16), 3, 60, 1);
        motor(w.addGear(300 + R(16) + R(40), 280, 40), 6, 60, 1);
      },
    },
    {
      name: 'Push force vs brake + weight',
      build(w) {
        const a = w.addGear(300, 260, 30);
        w.addForce(a, 0, -R(30), 100, 0);
        const b = w.addGear(a.x + 2 * R(30), 260, 30);
        b.brake = { torque: 3 };
        w.addWeight(b, 1, 5, 200);
      },
    },
    {
      name: 'Jammed loop (3 gears)',
      build(w) {
        const r = R(20);
        const a = motor(w.addGear(300, 320, 20), 2, 30, 1);
        w.addGear(a.x + 2 * r, 320, 20);
        w.addGear(a.x + r, 320 - Math.sqrt(3) * r, 20);
      },
    },
  ];
})();
