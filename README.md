# Science Simulations

Interactive physics simulations that run in the browser. It's a static site with no build step.

## Simulations

| Simulation | Folder |
| --- | --- |
| Gear Simulator: gear trains, motors, forces and loads | `simulations/gears/` |

## Layout

```
index.html               Homepage
assets/
  site.css               Homepage styles
  simulations.js         List of simulations shown on the homepage
  home.js                Builds the homepage cards and their artwork
simulations/
  gears/                 Gear Simulator (index.html, css/, js/)
```

## Adding a simulation

1. Create `simulations/<name>/index.html`. Give it a header link back to `../../index.html`.
2. Add an entry to `assets/simulations.js` with a title, link, subject, description and tags.
3. Optionally, add card artwork as a new function in the `ART` object in `assets/home.js`, and set `art` on the entry to that function's name.

## Running locally

Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000   # then visit http://localhost:8000
```

## Deploying to Cloudflare Pages

The site is plain static files, so it needs no build settings.

**Git integration (recommended).** Each push to `main` deploys automatically.

1. In the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Connect to Git**.
2. Pick this repository.
3. Framework preset: **None**. Build command: *(leave empty)*. Build output directory: `/`.
4. Deploy. The site is served at `<project>.pages.dev`. You can add a custom domain under **Custom domains**.

**Direct upload from the command line.** This needs Node 20 or later.

```sh
npx wrangler login
npx wrangler pages deploy . --project-name science-simulations
```
