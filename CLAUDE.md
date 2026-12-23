# Science Simulations

Interactive science simulations for students, organised by class. It's a plain static site (HTML, CSS and vanilla JS) with no build step and no dependencies. Every page works when opened straight from `file://` and when served.

- Live site: https://science-simulations.pages.dev (Cloudflare Pages project `science-simulations`)
- GitHub: https://github.com/noahbrase1/Science-Simulations (public). GitHub Pages is also still enabled on the repo.

## Layout

```
index.html               Homepage: one card per class
404.html                 Not-found page (uses root-relative /assets paths)
assets/
  catalog.js             window.CATALOG: every class, its topics and its simulations
  art.js                 Animated SVG artwork per class (keyed by class id)
  home.js                Builds homepage class cards
  class.js               Builds a class page from catalog.js (reads <body data-class>)
  site.css               Styles for homepage and class pages
classes/<class-id>/
  index.html             Class page (copy an existing one; change data-class and <title>)
  <sim-folder>/          One folder per simulation, self-contained
```

Current classes: `physics-1` and `chemistry`. Chemistry has no simulations yet.

## Adding a simulation

1. Build it in `classes/<class-id>/<sim-folder>/` with its own `index.html`, `css/` and `js/`. Link the header back to `../index.html`.
2. Add an entry to that class's `simulations` array in `assets/catalog.js`: `{ title, href: '<sim-folder>/index.html', topic, description, tags }`. The `topic` should match one of the class's `topics` strings.

## Conventions

- Use classic `<script>` tags with a global namespace per simulation (for example `window.CV`), not ES modules, so pages work from `file://`.
- Use the dark theme to match: background `#0f1115`, panels `#181b21`, cards `#1f232b`, lines `#2c313b`, accent `#e0b04f` (Physics 1 gold; Chemistry is `#5ec8b8`).
- Physics must be real, in SI units, with clean textbook numbers in the presets. Where motion is piecewise linear, solve events exactly instead of stepping through time.
- Simulation layout pattern: a top bar (back link, scenario presets, help), a time bar (play, reset, time slider, ±0.1 s, speed), the main canvas, a graph area, and a right-hand panel of cards (Setup, Predict, What happened, Display), plus a help modal.
- The prediction workflow: students lock in a prediction (the setup then freezes), run the simulation, get graded as Spot on / Close / Not quite, then can reveal "Show the math" with their own numbers.
- Save state to `localStorage` under a versioned key (for example `cv-carts-v2`). Bump the version when the saved format changes.

## Simulations

### Physics 1: Constant Velocity Carts (`classes/physics-1/constant-velocity/`)
- A 2D tabletop seen from above (metres, y up). Tracks are straight segments `{x, y, angle, length}` that can be dragged, rotated and resized. Carts `{trackId, s0, v}` ride a track at constant velocity; `s` is the distance from the track's 0 end.
- `js/model.js`: an event-driven exact solver. Carts are disks of diameter `cartSize` for collisions; colliding carts stop. Track ends are either bumpers or open. Also provides `CV.meeting`, `CV.closest` and `CV.crossing`.
- `js/view.js`: the camera (pan and zoom), table drawing, and the position-along-track and velocity graphs.
- `js/app.js`: the UI, dragging, presets, prediction with a map pin, grading (a textbook answer counts as correct), and the worked math.

## Testing

There's no test framework. Check changes like this:
- `node --check` each JS file.
- Model logic: load `model.js` in Node with `global.window = {}` and compare event times against hand calculations.
- UI: take headless Chrome screenshots (`"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --screenshot=... --virtual-time-budget=3000 --allow-file-access-from-files file://...`). Drive a scripted flow by copying `index.html` into the scratchpad with absolute `file://` asset paths and appending a `<script>` that dispatches input and pointer events. Use `--dump-dom` with `document.title` to read results.

## Deploying

Deployment is by **direct upload**, so pushing to GitHub does **not** update the live site. Deploy only when the user asks.

```sh
source ~/.nvm/nvm.sh && nvm use 22
S=<scratchpad>; rm -rf $S/site && mkdir $S/site
git -C ~/Science-Simulations archive main | tar -x -C $S/site && rm -f $S/site/.gitignore
cd $S && npx -y wrangler@4.20.0 pages deploy site --project-name science-simulations --branch main --commit-dirty=true
```

- Pin `wrangler@4.20.0`: the latest version needs Node 22.19 or later, and the newest Node installed is 22.17.1.
- Wrangler is already logged in through OAuth.
- Deploy only committed files (`git archive`), never the working folder.
- Cloudflare Pages strips `.html` and serves `404.html` for unknown paths.

## Related

The Gear Simulator was split out of this site. It lives in `~/Gear-Simulator` as a standalone project with local git and no remote, and it isn't on this site.
