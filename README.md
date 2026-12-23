# Gear Simulator

A browser-based sandbox for building gear trains and seeing how they move loads.

- Place gears of any size (8–100 teeth). They snap together so the teeth mesh, or onto a shared axle to make compound gears.
- Drive gears with **motors** (stall torque, free speed, direction) or with **push forces** that you aim in any direction.
- Hang **weights** on ropes wound around gears, and add **brakes** that resist motion.
- The physics is a real rigid-body simulation in SI units. Speeds follow the tooth ratios, torque is multiplied through the train, motors stall under heavy loads, and odd loops of gears jam.

## Running

Open `index.html` in a browser. There is no build step and nothing to install.

If you'd rather serve it:

```sh
python3 -m http.server 8000   # then visit http://localhost:8000
```

## Project layout

| File | Purpose |
| --- | --- |
| `index.html` | Page layout, toolbar, help dialog |
| `css/style.css` | Styles |
| `js/sim.js` | Model and physics: meshing, gear-train ratios, jam detection, integration |
| `js/render.js` | Canvas drawing of gears, motors, forces, weights |
| `js/presets.js` | Example scenes |
| `js/main.js` | Tools, mouse/keyboard input, side panel, main loop, saving |

The scene autosaves to the browser's localStorage.

## How the physics works

Every connected gear train has one degree of freedom. Each gear gets a speed ratio `k` relative to the train's first gear: `−teeth_a / teeth_b` across a mesh, and the same ratio across a shared axle. Torques and inertias are referred to that first gear (`T = Σ k·τ`, `I = Σ k²·I`), and the train is integrated as a single body. Motors follow a linear DC-motor torque–speed curve. Brakes and bearings add friction. If a loop of gears gives one gear two different ratios, the train is jammed.
