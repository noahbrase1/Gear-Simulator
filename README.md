# Science Simulations

Interactive physics simulations that run in the browser. It's a static site with no build step.

## Classes

The site is organised by class. Each class has its own page that lists its simulations.

| Class | Page |
| --- | --- |
| Physics 1 | `classes/physics-1/` |
| Chemistry | `classes/chemistry/` |

## Layout

```
index.html                 Homepage: pick a class
assets/
  catalog.js               Every class and its simulations (edit this to add things)
  art.js                   Animated artwork for each class
  home.js                  Builds the homepage class cards
  class.js                 Builds a class page from catalog.js
  site.css                 Styles
classes/
  physics-1/index.html     Physics 1 page
  chemistry/index.html     Chemistry page
```

## Adding a simulation

1. Build it in `classes/<class>/<simulation>/index.html`. Give it a header link back to `../index.html`.
2. Add it to that class's `simulations` list in `assets/catalog.js`, with a title, link, topic, description and tags.

## Adding a class

1. Add an entry to `assets/catalog.js` with an id, title, subject, colour, description and topics.
2. Copy an existing `classes/<id>/index.html`, then change its `data-class` and `<title>`.
3. Optionally, add artwork for it in `assets/art.js`.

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
