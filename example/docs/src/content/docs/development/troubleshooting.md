---
title: Troubleshooting
description: The failures of a docs build that are worth knowing before they happen.
---

Most of the time the theme is quiet; these are the failures that have a known cause.

## The site builds but a notebook says "not run"

`npm run build` (and the CI) converts the notebooks but does not execute them. Run them once, in
the project's Python:

```sh
(cd .. && uv sync --extra docs)
npm run notebooks -w docs -- execute
```

`starlight-notebooks execute` runs only the notebooks that changed (`FORCE=1` reruns all). The same
holds for the gallery, with `npm run gallery -w docs -- execute`; a card says "Figures will appear
when the examples run in the build" until then.

## A page has no "On this page"

A page with only "Overview" to list has no table of contents by design, so its text takes the
width. Add an `##` heading and the column appears.

## The search finds nothing in development

Pagefind indexes the site in a build, not in `astro dev` (`npm run dev`). Run `npm run build` and
`npm run preview`, or use the search of the deployed site.

## A link check fails on an injected page

The API reference and the `/numerics/` pages are routes the link checker cannot see; the theme
excludes them. A new route of a site's own needs an entry in the link validator's `exclude` (see
`lib/config.ts` and `starlight-links-validator`).

## The live demo does not start

`<PyodideDemo>` loads Python and the project's wheels from the browser, on the first click of "Run
the demo" (or when it scrolls into view with `autoStart`). If it fails:

- build the wheels with `npx starlight-pyodide wheels` in `docs/`, and check that
  `public/pyodide/wheels.json` exists;
- look at the message under the button: it names the missing wheel or package;
- only pure-Python dependencies can be installed by `micropip`; a compiled one needs a wheel built
  for Pyodide (see the Pyodide check in `pyodide.yml`).

## The code in a figure's legend is a formula that is not typeset

Figure labels are typeset with MathJax, page math with KaTeX. A label must be a single formula,
`$...$`; text inside a formula goes in `\text{...}`. A page with no figure formula loads no
MathJax.

## A light or dark figure looks wrong

A matplotlib figure has a `fig-N.dark.png` next to it, written by the gallery. A Plotly figure
follows the page's theme; a figure drawn for a white background should say `white_plot` in its
`layout.meta.web` (maxplotlib's web backend does). A site can override the data palette in its
`customCss`.

## The fonts are not the ones of the theme

The theme bundles Source Serif 4, Source Sans 3 and Source Code Pro through Fontsource; a site that
sets `banner`, `logo` or a component of its own keeps the theme's CSS unless its own `customCss`
overrides it. The share image (`/og.png`) uses Source Serif 4 even when the build machine has no
fonts.

## A page prints in the dark theme

The theme's print stylesheet forces light paper, black text and readable code, also when the reader
uses dark mode. If a site's own `customCss` sets colours with `!important`, it can override that;
keep `@media print` in mind.
