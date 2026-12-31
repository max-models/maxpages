# maxpages

The shared docs setup of the max-models projects (simgeometry, maybempi, mpiarray, patchwork,
plasmacoll, tree-d-3d, ...): one Astro + Starlight configuration, look, and notebook pipeline,
installed into each project's `docs/` instead of copied there. A change here reaches every site
when it bumps its version.

| Part | What it does |
|---|---|
| `maxpages-init` | Sets up the docs of a project: `docs/`, the workflow, a Renovate config, Makefile targets |
| `defineDocs()` | The whole `astro.config.mjs`: base path, KaTeX math (with macros), the theme, the API reference (starlight-pydocs) linked to the sibling projects, the link check, edit and GitHub links |
| `theme()` Starlight plugin | The palette and the serif headings, a header with the wave logo and "max-models / <site>", a stable/dev switch, a row of section links, a projects menu and a colour-scheme button, page titles with their section and description, a home page that opens with the showcase, a footer in columns, a "Cite" page and a 404 page, the KaTeX styles, the favicon and a share image. Used by `defineDocs`, or on its own in a site with its own config |
| `styles/tokens.css`, `styles/app.css`, `app/` | The design tokens (colours in dark and light, type, spacing, the data palette) as plain CSS custom properties that the docs theme maps onto, and, for the web apps of a project, framework-free components on them (`app.css`), Astro layouts (`AppLayout`, `AppHeader`, `AppShell`, `Card`), the colour scheme script (`theme.js`) and a Plotly template from the tokens (`lib/plotly-app-theme`); see the "Apps" page |
| `components/` | `NotebookHeader`, `NotebookImage`, `RawHtml`, `PyVistaScene`: what the converted notebook pages use; `GalleryGrid`, `CardPicture`, `FilmToggle`, `GalleryHeader`, `PlotlyFigure`: the gallery's (and the grid of the notebooks); `HomeWall`: the films and topics of the home page; `StartHere`: the list of links of a home page; `MethodCard`: one method card (see [Method cards](#method-cards)); `Header`, `Banner`, `Hero`, `SiteTitle`, `PageTitle`, `ThemeSelect`, `Search`, `Footer`: Starlight's, replaced |
| `starlight-notebooks` | Executes `tutorials/*.ipynb` (or another directory) and converts them into MDX pages (`tools/notebooks.py`, optionally on several MPI ranks) |
| `starlight-gallery` | Runs example scripts (matplotlib or Plotly) and turns them into a gallery: a grid of cards and one page per script with its docstring, interactive figure and code (`tools/gallery.py`) |
| `starlight-check-mdx` | Compiles every MDX page in seconds, to find a broken conversion before the build |
| `PyodideDemo`, `starlight-pyodide` | Live demos: the project's Python runs in the reader's browser with Pyodide, with sliders that call it again (see [Live demos](#live-demos)); `starlight-pyodide wheels` builds the wheels they install, `starlight-pyodide check` runs the package in Pyodide under Node |
| `.github/workflows/pyodide.yml` | The reusable check that the package runs in Pyodide: imports every module, runs the demos and optionally a test directory |
| `.github/workflows/docs.yml` | The reusable CI: install, notebooks, build, smoke test, deploy to GitHub Pages (the release and `devel` side by side) |
| `renovate-preset.json` | A Renovate preset that bumps the theme in `docs/package.json` and the workflow together |

The Python tool ships inside the npm package, so the notebook converter and the components
its pages import always come in matching versions.

## Using it in a project

In the root of a project, without installing anything first:

```sh
npx --package github:max-models/maxpages#v0 maxpages-init
cd docs && npm install
```

It writes `docs/` (`package.json`, `astro.config.mjs`, `content.config.ts`, a home and an
installation page), `.github/workflows/docs.yml` and `renovate.json`, from what it finds: the
repository from the git remote, the description from `pyproject.toml`, the package in `src/`,
notebooks in `tutorials/` and scripts in `examples/`. Files that exist are kept (`--force`
overwrites them, `--dry-run` only shows what it would do), and it prints the Makefile targets.
`--migrate` moves a project from the old copied setup: it removes the files the theme replaces
and swaps their dependencies in the existing `docs/package.json` for the theme.

By hand, in `docs/`:

```sh
npm install github:max-models/maxpages#v0
```

`docs/package.json` then needs only:

```json
{
  "dependencies": {
    "@astrojs/starlight": "^0.42.6",
    "@max-models/maxpages": "github:max-models/maxpages#v0",
    "astro": "^7.3.8",
    "sharp": "^0.35.3"
  }
}
```

`docs/astro.config.mjs` holds what is particular to the project:

```js
// @ts-check
import { defineDocs } from '@max-models/maxpages';

export default defineDocs({
	repo: 'simgeometry', // github.com/max-models/simgeometry, served at max-models.github.io/simgeometry/
	title: 'simgeometry',
	description: 'Shapes, structured grids, and domains for numerical simulations.',
	pythonPackage: 'simgeometry', // adds an "API reference" sidebar group
	nav: [
		{ label: 'Getting started', link: '/getting-started/installation/' },
		{ label: 'Examples', link: '/examples/' },
		{ label: 'Development', link: '/development/docs/' },
		{ label: 'API', link: '/api/simgeometry/', section: '/api/' },
	],
	sidebar: [
		{ label: 'Getting started', items: [{ label: 'Installation', slug: 'getting-started/installation' }] },
		{ label: 'Examples', items: [{ autogenerate: { directory: 'examples' } }] },
	],
});
```

Other options:

| Option | |
|---|---|
| `path` | A sub-path of the repository's site for the docs, e.g. `'docs'` for `<owner>.github.io/<repo>/docs/`, when the site's root is something else (an app on the app layouts). Default: the root |
| `owner`, `branch` | GitHub owner (default `max-models`) and the branch of the edit and source links (default `devel`) |
| `source` | Where the source lives, when not on GitHub: `{ url: 'https://gitlab.example.org/group/repo' }` points the "Source on ..." and "View on ..." links, the edit, license and CITATION.cff links, the social icon and the API reference's source links there (`host` `'github'` or `'gitlab'`, guessed from the URL; `label`, the name in "Source on <label>"). Colab, Binder and the GitHub release badge need github.com: elsewhere the launch buttons are left out and the badge comes only from PyPI (`release: { pypi }`). `false` for no source links |
| `pydocs` | Overrides for the starlight-pydocs package entry |
| `inventories` | Sphinx inventories for the API reference (default Python and NumPy) |
| `crossref` | Sibling projects whose API reference the annotations link to, e.g. `['mpiarray']`. Default: the max-models projects among the dependencies of `pyproject` (`../pyproject.toml`); `false` for none |
| `projects` | The "Projects" menu of the header: by default loaded in the browser from `projectsUrl`, with the list in `lib/projects.ts` until it loads; a list of the site's own (not loaded), or `false` to hide it |
| `projectsUrl` | The JSON list the menu loads, default `https://max-models.github.io/projects.json`; `false` keeps the built-in list |
| `launch` | `['colab', 'binder']`: buttons on the notebook pages that run the notebook there |
| `cpp` | `true` or `{ root }` for a project whose code is not Python (C++, Fortran, ...): `ref:` links and `snippet=` code blocks that read the source, checked at build time (see [Code references](#code-references)). `root` is the folder the paths are relative to, default the one above `docs/`. Leave out `pythonPackage` and `crossref: false` for no Python parts |
| `remarkPlugins` | Remark plugins for every Markdown and MDX page, after the theme's own (and after the code references) |
| `math` | `{ macros: { '\\vect': '\\boldsymbol{#1}' } }`: KaTeX macros for every page, also in the formulas of Plotly figures. With `equations: true`, a display equation with a `\label{eq:key}` is numbered (\tag) and `\eqref{eq:key}` or `\ref{eq:key}` becomes its number; `numberEquations: true` numbers every display equation |
| `logo` | Starlight's logo, e.g. `{ src: './src/assets/logo.svg' }`; without one the title has the max-models wave before it, `false` for neither. The favicon is the max-models one unless `public/favicon.svg` exists or `starlight.favicon` is set |
| `release` | The link to the latest release under the home page's title: from the GitHub releases by default, from PyPI with `{ pypi: 'distribution-name' }`, `false` for none |
| `methodcard` | `true` or `{ title, exclude }`: the [method cards](#method-cards) of the package, on its API pages and a catalogue page |
| `shareImage` | `false` for no share image (`<base>/og.png`, the header picture with the title and description, for link previews) |
| `colorScheme` | The colours of a first visit: `'light'` (default, the paper palette) or `'auto'`, the reader's system setting. The button in the header still moves a reader through light, dark and auto |
| `searchProjects` | `false` to search the site alone; by default the search also finds the pages of the other projects of the menu (see [Search](#search)) |

and `starlight` / `astro` for anything else, merged over the result, e.g.
`astro: { redirects: { '/tutorials/': '/guides/' } }` (site-root paths; `defineDocs` adds the base
path to the targets, which Astro does not) or `starlight: { plugins: [...] }`.
A nav link is "current" on every page under its first path segment, or under `section`, and its
`description` shows in the `<StartHere />` list of the home page.

`docs/src/content.config.ts`:

```ts
export { collections } from '@max-models/maxpages/content';
```

Delete the copies the theme replaces: `src/components/{Header,NotebookHeader,NotebookImage,RawHtml}.astro`,
`src/utils/base.ts`, `src/styles/custom.css`, `scripts/check-mdx.mjs`, `tools/notebooks.py`,
`tools/mpi_kernel.py`, and the direct dependencies on katex, remark-math, rehype-katex,
starlight-pydocs, starlight-links-validator, @astrojs/markdown-remark and @mdx-js/mdx
(`maxpages-init --migrate` does both).
A site's own `customCss` still works and loads after the theme's.

### The home page

The home page (`template: splash` with a `hero` in its frontmatter) is a page like the others, with
the sidebar and the same title and lede. Under the title come the `hero.actions` as a line of links
with the latest release, `heroInstall` as a command to copy, and then, from the
[catalogue](#categories-and-the-showcase) of the converted notebooks and scripts, without a line in the page itself:

- **Showcase**: up to six films or figures, the first one large, with a link to all of them. A site
  without a showcase shows the figures of its examples instead.
- **Tutorials by topic**: the categories with their descriptions and number of pages.

The text of the page follows. A site without any converted figure has a picture beside the title: its own
from `docs/src/assets/hero.svg` when there is one, otherwise streamlines of the flow past a cylinder in
the accent colour, placed differently on each site (seeded by the site title).

The site's figure is an animated SVG written with plasma-plots, usually by a `docs/hero.py` that runs
the package on a small case; its marks take the site's colours in light and dark mode:

```python
from plasma_plots.hero import HeroFigure

fig = HeroFigure(xlim=(0, 4), ylim=(-1, 1))
line = fig.line(x, y, tone="accent", opacity=0.6, title="shown on hover")
fig.tracer(line, duration=6)  # a dot drifting along the line
fig.save("docs/src/assets/hero.svg")
```

`heroBackground` in the frontmatter replaces either with an image, or removes it:

```yaml
heroBackground: ../../assets/header.png
# or a pair: heroBackground: { dark: ../../assets/header-dark.png, light: ../../assets/header-light.png }
# or none:   heroBackground: false
```

`heroBackground` also shows beside the title of a site with a showcase. The tracer dots stand still for
readers who prefer reduced motion. `hero.image` still shows an image beside the title, as in Starlight.

The latest release is read at build time (see `release`; the docs workflow passes `GITHUB_TOKEN` for the
API, a local build reads the redirect of the releases page). A `hero.title` that is a sentence rather than
the project's name gets the name above it. `heroInstall` in the frontmatter shows a command to copy:

```yaml
heroInstall: uv add simgeometry
```

`<StartHere />` turns the header links into a list of links, with the `description` of each nav link,
so the two stay in step (and point into `/<repo>/dev/` in the dev build). `exclude` leaves some out,
and list items in its slot come after them:

```mdx
import StartHere from '@max-models/maxpages/components/StartHere.astro';

## Start here

<StartHere exclude={['Development']}>
  <li><a href="/simgeometry/getting-started/quickstart/">Quickstart</a> The shortest way in.</li>
</StartHere>
```

`maxpages-init` writes a home page with both, and nav links with descriptions.

Starlight's
`<Card>` and `<LinkCard>` show as a ruled list, without boxes or icons. Starlight's own 404 page gets
no picture and the header's links as places to start from (a site's `src/content/docs/404.md` keeps
its own).

### Categories and the showcase

The folders of the notebooks and scripts are the catalogue of the site:

```
tutorials/
  first_steps/          a category: a closed group in the sidebar, a heading on the index page,
  solvers/              a topic on the home page
  showcase/             the showcase: not listed with the tutorials
    fluids/             a category of the showcase page
```

- A page is named after its file alone (`tutorials/solvers/multigrid.ipynb` is `/examples/multigrid/`), so
  moving a notebook to another category changes no address.
- What is in `showcase/` is for looking at, the rest is for learning. The showcase gets the page `/showcase/`
  (unless the site has its own `showcase.mdx`), the first link in the header, the first group of the
  sidebar and the top of the home page.
- In the sidebar, `{ autogenerate: { directory: 'examples' } }` becomes the index, the pages without a
  category and a group per category. Nothing changes for a section without folders. Hand-written pages in
  the section stay, after the groups.
- A top group of the sidebar with eight entries or more starts closed, unless the page is in it.
- The text of a card is the first sentences of the page, up to about 150 characters: the first sentence should say what the page shows.
- The home page shows one page of each category in turn, films first. A category with `"lead": true` comes
  before the others, with all its pages.
- Order, labels and descriptions come from `groups` in `docs/package.json`, keyed by the folder;
  folders not named there follow alphabetically, labelled after the folder:

```json
"starlight-notebooks": {
	"section": "examples",
	"groups": {
		"showcase": { "description": "The lede of the showcase page." },
		"showcase/fluids": { "label": "Fluids", "lead": true },
		"first_steps": { "label": "First steps", "description": "A mesh, a field and a solve." }
	}
}
```

The picture of a card is the notebook's first film, else its first figure. A film is a Plotly figure
with frames or a GIF; the converter draws it into a small looping WebP (`tools/film.py`: heatmaps, lines
and markers in one plane plot, a few hundred kB instead of the tens of MB of the figure) and a still.
Another film (3-D, several subplots) shows its first frame. A page without any figure gets a drawn pattern. To choose the picture, tag a cell
`thumbnail`: its output is used, also with `remove-cell`. The films stand still for readers who prefer
reduced motion, and **Pause films** stops them. Drawing needs NumPy and Pillow in the project's Python
(matplotlib brings both).

### Pages

- Above the title, the sidebar groups that hold the page ("Examples / Basics"); under it, the page's
  `description` as a lede, unless the text opens with it anyway (converted notebooks and gallery
  scripts) or the page is built in code (the API reference).
- The sidebar groups are in sentence case without a guide line, the current page on a tinted
  ground; no rules separate the sidebar, the text and "On this page".
- "On this page" is left out where it would list only "Overview", so the text and the code get
  its width; on the API pages it lists the classes and functions, not their methods. The home
  page's title in the browser is the site's name alone.
- Asides are a tinted box with a small label (no coloured bar), previous/next one ruled row, the
  notebook header a line of links.

### Type, text width, figures and code

- Type: Source Sans 3 for the text, Source Serif 4 for the headings, Source Code Pro for code,
  bundled with the theme (fontsource), so every reader sees the same.
- Running text (paragraphs, lists, headings, asides) keeps a book's measure, `--mm-measure`
  (70ch, about 67 characters); the whole column stops at `--mm-content-max` (56rem) on a wide
  screen, so code, figures and tables do not grow to 1500 px. Figures and code take the column,
  running text does not. A captioned figure is numbered, and its caption stays at the measure.
- The page title and `h1`-`h3` are Source Serif 4; `h4` and below are the sans.
- A display equation is centred in the measure; a numbered one keeps its number at the right of
  the text, not of the whole column.
- Figures with a caption (`<PlotlyFigure caption="..." />`, `<NotebookImage caption="..." />`)
  are numbered on each page, "Figure 1.", as in a paper; figures have no box around them.
- Code blocks sit on a sheet a step lighter than the page (`--mm-code-bg`), with a hairline frame
  and a header strip naming the language that also holds the copy button; plain text (a notebook
  cell's output) has no strip and a darker ground (`--mm-output-bg`). Shell commands get a plain
  frame, not a terminal window; the syntax colours are the quieter `min-light`/`min-dark` themes.
  A site's own `starlight.expressiveCode` replaces these settings.
- Under a figure: **Full screen**, **PNG** and **SVG** downloads, **Data (CSV)** and a **Data**
  table (from the Cartesian traces), and **Reset**; on a touch screen they are always visible.
  A static figure opens its full size in a new tab, and its size is read from the file, so the page
  does not move while it loads.
- The gallery saves a dark copy of each matplotlib figure (`fig-N.dark.png`: black text and lines
  turned light, white backgrounds dark, the data's colours kept), shown in dark mode.
- `@media print` forces the paper palette and black text, hides the chrome and the actions, wraps
  code, keeps figures, tables and method cards from breaking, and prints the page's URL at the end.
  It works from dark mode too; the code uses Expressive Code's light token colours on white.
- Under the title, **Edit this page**, **Report an issue** and **Copy link**; the Starlight edit
  link in the footer keeps working. The footer also has a **Back to top** link, and a
  reading-progress hairline runs along the top where the browser supports scroll-driven
  animations.

### Footer, citation and share image

Below every page, the footer in columns: the site's name and description; its links (the source,
the releases, the license, the "Cite" page); and the project family (`https://<owner>.github.io/`
and the owner on GitHub). The sibling sites are in the header's "Projects" menu.
`defineDocs` reads them from the project next to `pyproject`:

- the license from `license` in `CITATION.cff`, `license = "..."` in `pyproject.toml`, or the first
  line of `LICENSE`/`LICENSE.txt`/`LICENSE.md`, which it also links to;
- the citation from `CITATION.cff` (its `preferred-citation` if it has one): a `<base>/cite/` page
  with a one-line citation and BibTeX.

The share image `<base>/og.png` (1200 x 630, with `og:image`, its alt text and `twitter:card` in
every page's head) is what GitHub, Slack and Mattermost show for a link to the site. It is
rendered with the bundled Source Serif 4, and a long title is wrapped or fitted rather than cut
off; the build machine's fonts do not matter.

### Search

The search of a site also finds the pages of the other projects of the menu (the list in
`lib/projects.ts`): a build merges their Pagefind indexes into its own (`pagefind.mergeIndex`), and
each of their results names its project ("Halo exchange · mpiarray"). The site's own results count
four times as much (`SIBLING_WEIGHT` in `lib/search-sites.ts`), so they come first when they match
as well. Pagefind gives up on the whole search when one merged index fails to load, so the build
merges only the indexes that load and come from the same Pagefind release (major and minor) as
its own, and logs how many: a project without a site yet, or one built with another Pagefind, is
left out until the next build. `searchProjects: false` turns this off; `npm run dev` has no search. The search dialog uses the
site's palette, names the project of a sibling result, and `/` opens it (as well as the key
hint of the header button).

### The projects menu

Every site reads the menu from [`projects.json`](https://max-models.github.io/projects.json) in
[max-models.github.io](https://github.com/max-models/max-models.github.io) (`public/projects.json`)
when a page loads, so a new project appears on all sites once that file is pushed, without a theme
release or a rebuild:

```json
[
	{ "repo": "mpiarray", "title": "mpiarray", "description": "Distributed NumPy/CuPy arrays with halo exchange" },
	{ "repo": "gallery", "owner": "spokes3d", "title": "Magnetron gallery", "description": "Magnetron and spoke-formation studies" }
]
```

`owner` defaults to `max-models`; the link is `https://<owner>.github.io/<repo>/`. The list in
`lib/projects.ts` is what a page shows without JavaScript or when the file does not load, and the
candidates of `crossref` (with `pythonPackage`); add a project there too, at the next release.

### Notebooks

`starlight-notebooks <execute|convert|clean>` runs in the project's Python (`$DOCS_PYTHON`, else
the nearest `.venv`, else `python3`), which needs `nbclient`, `nbformat` and `ipykernel`; run it in
`docs/`. Defaults suit a project with notebooks in `tutorials/`; otherwise, in `docs/package.json`:

```json
"starlight-notebooks": { "source": "../guides", "mpiRanks": 4 }
```

The max-models projects keep the notebooks in `tutorials/` and publish them in one Examples
section with `"section": "examples"`; the scaffold sets this up.

`source` is the notebook directory, whose subdirectories are
[categories](#categories-and-the-showcase), `section` the URL section
(default: the directory name),
`mpiRanks` runs every notebook under `mpiexec -n <ranks>` when mpi4py and an MPI launcher are
installed (`DOCS_MPI_RANKS=1` for a quick serial run). The cell tags `remove-cell`, `hide-input`,
`fold-input`, `fold-output` (outputs in a closed box, titled by the cell metadata `fold_summary`),
`remove-output`, `raises-exception` and nbclient's `skip-execution` are honoured, notebook
metadata `docs_order` sets the sidebar position, and `docs_timeout` the seconds per cell of that
notebook (default 600; e.g. for a first cell that installs and compiles a Julia package).

The index page of the section has a grid of cards of the other notebooks (but not the showcase's), by category:
at the end of `index.ipynb`, or after its cell tagged `notebook-grid`; without an index notebook
the tool writes an index page with only the grid (`"grid": false` turns it off). With `launch`
set, the pages get "Open in Colab" / "Launch Binder" buttons, except for notebooks run on several
MPI ranks or with the metadata `docs_launch: false`. See the docstring of `tools/notebooks.py` for
the rest.

#### Interactive Plotly figures

A cell whose output is a Plotly figure (`fig.show()`, or a plasma-plots plot with
`backend="plotly"`) becomes an interactive chart in the site's light/dark theme: the tool writes
the output's `application/vnd.plotly.v1+json` to `<n>.plotly.json` next to the page's images and
shows it with `PlotlyFigure`, the component of the gallery. plotly.js loads only when the figure
scrolls into view. A `"plotly-figure"` metadata dict with a `title` adds a caption below it
(plasma-plots sets one: `display_bundle(fig, title=...)`). With plasma-plots,
`plasma_plots.set_backend("plotly")` at the top of a notebook makes every plot interactive.

#### Interactive 3-D scenes

A cell can show a PyVista scene that the reader can rotate: the page shows a picture of it and an
**Interactive 3-D view** button (with the download size) that loads the scene, a standalone vtk.js
page, only when clicked, as each is a few MB; "Open in a new tab" opens it on its own. With
plasma-plots, the last line of the cell is

```python
plasma_plots.scene(plotter, alt="Isosurfaces of a helical mode in a torus")
```

Any project can produce one: an output (`display_data` or `execute_result`) is a scene when its
metadata has the key `"pyvista-scene"`, with `text/html` the standalone page of
`plotter.trame.export_html(...)` and `image/png` a screenshot of it. Display an object whose
`_repr_mimebundle_` returns both:

```python
import base64, tempfile
from pathlib import Path

class Scene:
    def __init__(self, plotter, alt=None, title=None):
        self.plotter, self.alt, self.title = plotter, alt, title

    def _repr_mimebundle_(self, include=None, exclude=None):
        with tempfile.TemporaryDirectory() as tmp:
            self.plotter.screenshot(f"{tmp}/scene.png")
            self.plotter.trame.export_html(f"{tmp}/scene.html")  # needs trame and trame-vtk
            png = base64.b64encode(Path(tmp, "scene.png").read_bytes()).decode()
            html = Path(tmp, "scene.html").read_text()
        data = {"text/html": html, "image/png": png}
        return data, {"pyvista-scene": {"alt": self.alt, "title": self.title}}
```

`alt` is the alt text of the picture (default the `title`), `title` an optional caption. The
tool writes the scene and the picture as `<n>.html` and `<n>.png` next to the page's images in
`public/<section>/<slug>/`; like the images, they are replaced at every conversion and removed with
the page when its notebook is deleted. Elsewhere in a site, the component works directly in MDX,
with a scene under `public/` and an imported picture:

```mdx
import PyVistaScene from '@max-models/maxpages/components/PyVistaScene.astro';
import torus from '../../assets/figures/torus.png';

<PyVistaScene src="/pyvista/torus.html" image={torus} alt="Isosurfaces in a torus" />
```

`src` is the site-root path of the HTML under `public/` (the base path is added), `image` an
imported image or the site-root path of one under `public/`. Without the HTML file only the picture
is shown, so a build without trame still works.

### Gallery

`starlight-gallery <execute|convert|clean>` builds a gallery from plain Python scripts in `examples/`
(or another directory): a grid of cards with thumbnails, and a page per script with its description,
the figures and the code. It runs in the same Python as the notebooks, plus whatever the scripts
import (matplotlib, plotly, ...).

```python
"""Sine waves

Three harmonics of a fundamental wave, and their sum.   <- the text of the card

More Markdown, with $math$, goes on the page above the figure.
"""

import plotly.graph_objects as go

...
fig.show()
```

The first docstring line is the title, the first paragraph after it the text of the card, the rest the
page text. A script shows its figures the usual way, so it also runs on its own: `fig.show()` for
Plotly (an interactive plotly.js figure, with the site's light/dark colours, animations included) and
`plt.show()` for matplotlib (a PNG); every figure a script shows is on its page, and a script that
shows none fails. Below the figures the page has the code without the docstring, a download link, and
what the script printed. Subdirectories are [categories](#categories-and-the-showcase), as for the notebooks; `README.md` in the directory is the introduction of the
gallery page. Settings, in `docs/package.json`:

```json
"starlight-gallery": { "source": "../examples", "section": "example-scripts", "title": "Scripts" }
```

(the max-models layout: the scripts are a Scripts group of the Examples section, next to the
notebooks in `examples/`). Add `starlight-gallery convert` after `starlight-notebooks convert` in the
`dev` and `build` scripts, a `{ label: 'Scripts', items: [{ autogenerate: { directory: 'example-scripts' } }] }`
entry in the Examples sidebar group, and call the CI with
`gallery: true` to run the scripts there. Locally, `starlight-gallery execute` runs the scripts that
changed (`--force` all of them).

The Makefile targets become:

```make
DOCS_ENV = DOCS_PYTHON=$(abspath $(PYTHON))
NOTEBOOKS = cd docs && $(DOCS_ENV) npx starlight-notebooks

docs-notebooks:  ## execute the changed tutorials and convert all of them (FORCE=1 reruns all)
	$(NOTEBOOKS) execute $(if $(FORCE),--force,)
	$(NOTEBOOKS) convert

docs-dev:  ## live preview at http://localhost:4321/<repo>/
	$(NOTEBOOKS) convert
	cd docs && $(DOCS_ENV) DOCS_VALIDATE_LINKS=false npx astro dev

docs-build:  ## the static site in docs/dist, as in CI
	$(NOTEBOOKS) convert
	cd docs && npx starlight-check-mdx && $(DOCS_ENV) npx astro build
```

### Images in dark mode

A Markdown image `![…](../../assets/figures/energy.png)` that has an `energy.dark.png` next to it
shows the dark variant in dark mode and the image in light mode, switched with the theme toggle
(Starlight's `light:sl-hidden` and `dark:sl-hidden` classes, a remark plugin in
`lib/dark-images.ts`). Pages write the image once; a figure script writes both files, e.g. a
Matplotlib figure drawn a second time in a dark style with a transparent background. Images
without a `.dark` variant, site paths (`/…`) and remote images are shown as they are.

### Code references

For a project whose code is C++ (or Fortran, ...), `cpp: true` turns on two things for every page. Both
read the source when the docs are built, so they cannot go stale, and both fail the build when the code
they name is gone.

A `ref:` in inline code is a link to the definition of a function or class, with the line found by
searching for it:

```md
`PICLoop::loop` is at `ref:modules/pic/src/Pic.cpp#PICLoop::loop`.
```

renders as a link `Pic.cpp:316` (the full path and symbol are its tooltip) to `Pic.cpp#L316` in the
repository, on the branch of the `branch` option (the `source` option sets the forge). Without a symbol,
`ref:path` links to the file.

A code block with `snippet=` shows the definition itself, read from the source, titled with its file and
line; the text inside the block is ignored:

````md
```cpp snippet="modules/pic/src/Pic.cpp#PICFunctions::oneLoop"
```

```cpp snippet="modules/pic/src/PicComputation2DCartesian.cpp#borisLeapFrog2DCartesian" from="for (auto k"
```
````

`from="text"` keeps the block that starts at the first line containing the text, to its closing brace;
`lines="1-6"` keeps those lines of the definition (1 is the signature). Snippets are limited to 80 lines.

A symbol is a function, or a class, struct, union or enum, whose definition starts in column 0, as clang-format
leaves it (namespaces not indented). `#symbol@2` takes the second match, for overloads, and a symbol with an
argument prefix such as `to_json(json& j, const Collision&` is matched as written. Methods defined inside a class
body are not found: refer to the class. Braces are counted to find the end of a block, so braces in string or
character literals can confuse it.

### Plotly figures

`PlotlyFigure` shows a Plotly figure from its JSON on any page, the way the gallery and the
notebooks show theirs: plotly.js is a separate chunk loaded only when the figure scrolls into
view, so a page without figures does not load it, and the figure is drawn in the site's light or
dark colours, which follow the theme toggle (text, grid and backgrounds, and the data palette
below). Put the file under `docs/public/` and use it in an MDX page:

```mdx
import PlotlyFigure from '@max-models/maxpages/components/PlotlyFigure.astro';

<PlotlyFigure src="/figures/waves.plotly.json" alt="A sine and a cosine wave" aspect={2} />
```

`src` is relative to the site root (the component adds the base path); `alt` and `aspect` (width
over height, so the page reserves the space before the figure loads) are optional and default to
the figure's hints.

`caption` adds a caption below the figure. `poster` (and `posterDark` for dark mode) is a picture
of the figure, e.g. a PNG written with it, shown until plotly.js has drawn the figure and in place
of it without JavaScript, for search engines and link previews; a poster that is missing is left
out.

The figure is drawn like a web chart: axis lines only at the bottom and left, quiet tick labels,
light grid lines, hover labels in the page's colours. Black takes the text colour and white the
page background ("ink and paper"), except for labels on a colour map, so a figure drawn for a white
page, e.g. converted from Matplotlib, reads in dark mode too.

On a phone the figure is laid out compact: taller than on a desktop, small margins, room for an
animation's controls, and the titles and the legend as text around the plot: the title and the y
axis's title above it, the legend below it (a tap on an item hides its traces). They add to the
height of the figure instead of taking it from the plot, which keeps its aspect ratio. The colour
bars lie horizontally below the plot, one row each, so the plot keeps the full width; they too
add to the height. On a touch screen the hover toolbar is replaced by the figure's own
**Full screen**, **PNG**, **SVG**, **Data** and **Reset** controls; a drag scrolls the page
instead of zooming.

An animation redraws its heatmaps on every frame, and a browser shows a new heatmap only once it
has decoded its picture; until then the previous frame's heatmap stays underneath, so the figure
does not flash to the page's background between frames.

**Films.** An animation of heatmaps with a slider, as plasma-plots and maxplotlib write it, is played
by the page (`lib/film.ts`): while it moves, a canvas behind the axes shows the fields, drawn by
the GPU (WebGL 2, with [twgl.js](https://twgljs.org)) at the screen's rate, with the values blended
between two frames; at rest plotly.js draws the nearest frame, with its hover labels, zoom, legend
and downloads. The play button and the slider are the page's own. The player takes heatmaps of evenly spaced cells on
fixed colour scales (`cmin` and `cmax`, or `zmin` and `zmax`), any number of them on top of each
other, plain lines, frames that change the title, and zooms (frames that change the ranges of linear axes).
plotly.js plays every other animation, and all of them in a browser without WebGL 2.

**Formulas.** A label that is one formula, `$...$`, is typeset as LaTeX: in titles, axis titles,
legends, annotations and colour bars (plotly.js does not typeset hover labels). Text in a formula
goes in `\text{...}`, e.g. `$\sigma_s\text{ [m}^2\text{]}$`: plotly.js takes the whole label as
one formula. The component loads MathJax 3 (TeX to SVG, about 680 kB compressed) with the first
figure on a page that has a formula, so other pages load nothing more; the KaTeX macros of the
site (`math.macros`) apply to the figures too. Body math is KaTeX and figure labels are MathJax;
both use the same macros, and a page with no figure formula loads no MathJax. plasma-plots writes its labels this way with
`plasma_plots.set_math("latex")`.

**Web figures.** maxplotlib writes figures for this component, from a maxplotlib `Canvas` or any
Plotly figure: `canvas.savefig("docs/public/figures/waves.plotly.json", backend="plotly")` or
`maxplotlib.web.write_web_figure(fig, path, alt=...)` (plasma-plots through maxplotlib). A web
figure is Plotly JSON without a template, a fixed size or backgrounds of its own, with hints in
`layout.meta.web`: `version`, `title`, `alt`, `aspect` and `white_plot`. Any other Plotly JSON
(`fig.write_json(...)`) works too, without the hints.

**The data palette.** `styles/theme.css` defines eight data colours, `--mm-data-1` to
`--mm-data-8`, after the colour-blind safe palette of Okabe and Ito, lighter in dark mode. They
are the colorway of every figure, so traces without a colour of their own take them in order. A
trace whose colour came from a default cycle carries its position as `trace.meta.color_slot`
(maxplotlib sets it for Matplotlib's `C0`..`C9`, Plotly's colorway and Okabe–Ito) and takes the
palette colour of that position; a black trace, such as a reference curve, takes the text
colour. Other colours and colormaps stay. A figure with `white_plot` keeps a white plot area
and its own colours, for figures whose colours were chosen for a white background. A site can
override the palette in its `customCss`, for both `:root` (dark) and `:root[data-theme='light']`.

### Live demos

`<PyodideDemo>` (from `@max-models/maxpages/components/PyodideDemo.astro`) runs a demo's
Python in the reader's browser with [Pyodide](https://pyodide.org), version `PYODIDE_VERSION` of
`lib/pyodide.mjs`. It waits for the reader to click **Run the demo** (about 10 s and several MB
the first time); `autoStart` starts it when it comes near the screen instead. The Python, `docs/src/components/<name>_demo.py`, defines `run(**values)`,
one keyword argument (with a default) per control, and returns
`{"figure": <Plotly figure dict, or a list>, "numbers": {label: value}, "text": "..."}`:

```mdx
import PyodideDemo from '@max-models/maxpages/components/PyodideDemo.astro';
import code from '../../../components/leapfrog_demo.py?raw';

<PyodideDemo
	code={code}
	controls={[
		{ name: 'dt', label: 'Time step', min: 0.05, max: 1.5, step: 0.05, value: 0.3 },
		{ name: 'density', label: 'Density', min: 16, max: 21, value: 1e19, log: true, unit: 'm<sup>-3</sup>' },
		{ name: 'gas', label: 'Gas', options: ['Ar', 'He'], value: 'Ar' },
	]}
	caption="What the figure shows."
/>
```

The figures are live `PlotlyFigure`s (`<PlotlyFigure live />`, sent their figure by `mm:figure`
events), in the site's palette and theme. The page installs the wheels listed in
`pyodide/wheels.json` of the site: the project's, and except on the release build the devel
dependencies of `[tool.uv.sources]`, which micropip cannot take from git. `pyodide: true` in the
docs workflow builds them (`npx starlight-pyodide wheels` in `docs/` locally, into
`public/pyodide/`, which belongs in `.gitignore`); everything else comes from Pyodide's packages
or PyPI and must be pure Python. The example site's
[Live demos](https://max-models.github.io/maxpages/dev/development/live-demos/) page
documents the props.

`.github/workflows/pyodide.yml` checks that the package runs there: it installs the wheels in
Pyodide under Node, imports every module of the package but `__main__` (`skip: <regex>` leaves
more out, `forbid` lists modules that must not load, default `cupy,mpi4py`, and `packages: numpy`
loads Pyodide packages first, for optional dependencies the modules or tests import), runs each
demo's `run()` with its defaults and, with `pytest: tests/portable`, a test directory against the
installed wheel:

```yaml
jobs:
  pyodide:
    uses: max-models/maxpages/.github/workflows/pyodide.yml@v0
    with:
      pytest: tests/portable
```

Locally, in `docs/`: `npx starlight-pyodide wheels`, `npm install --no-save pyodide@<version>`,
`npx starlight-pyodide check`.

### Method cards

A package whose numerical methods carry [method cards](https://github.com/max-models/methodcard)
(equations, order of accuracy, assumptions, references, declared with methodcard's `NumericalMethod`
mixin or `@method` decorator) shows them with

```js
export default defineDocs({ /* ... */ pythonPackage: 'freeofcharge', methodcard: true });
```

- each method's API page gets a "Numerics" section: methodcard's griffe extension, added to the
  starlight-pydocs entry (griffe then runs in the project's Python, `DOCS_PYTHON` or the nearest
  `.venv`, which has methodcard, rather than in `uvx`);
- `<base>/numerics/` lists every card by module, linked from the sidebar ("Numerics", or
  `methodcard: { title: 'Methods' }`), each card with its equations in KaTeX (with the site's
  `math.macros`), a link to its API entry and to its source; `exclude: ['pkg.private.']` leaves
  methods (or whole modules, with a trailing dot) out;
- `pages: true` adds one page per module, `<base>/numerics/<module>/` (`slowing_down` becomes
  `slowing-down`), and turns the sidebar link into a "Numerics" group: the overview, then the
  modules, titled by `labels: { 'pkg.chain': 'Injector chain' }` or after the module name;
- `index: false` leaves the overview to the site: a hand-written
  `src/content/docs/numerics/index.mdx` (text with `<MethodCard>`s where they belong), still
  first in the sidebar group;
- a `sidebar` that links to the pages itself (`{ label: 'Mesh', link: '/numerics/solver-mesh/' }`,
  at any depth) gets no "Numerics" group: the site weaves the pages into its own sections, next
  to the guides of the same part of the model;
- `usedBy: { 'pkg.pusher.push': [{ label: 'Landau damping', link: '/examples/landau-damping/' }] }`
  lists on each card the pages that use the method ("Used in"), from data the site generates;
- a card also shows what the method conserves, up to where it is stable and what is proved about it,
  and next to each claim what backs it (a SymPy rule, a measured order, a test, a proof), from the
  `methodcards.json` that `pytest --methodcard-update` writes; a claim without a label is text only;
- `<MethodCard name="freeofcharge.deposition.deposit" />`, from
  `@max-models/maxpages/components/MethodCard.astro`, puts one card into an MDX page.

The cards come from `methodcard export <package>`, run once when the config loads; it reads the
source with griffe, like the API reference, so nothing is imported.

### CI

`.github/workflows/docs.yml` of the project:

```yaml
name: Docs
on:
  push: { branches: ["main", "devel"] }
  pull_request: { branches: ["main", "devel"] }
  workflow_dispatch:
permissions: { contents: read, pages: write, id-token: write }
concurrency: { group: "docs-${{ github.ref }}", cancel-in-progress: true }
jobs:
  docs:
    uses: max-models/maxpages/.github/workflows/docs.yml@v0
    with:
      smoke-paths: |
        examples/index.html
        api/simgeometry/index.html
```

Inputs: `extras` (default `docs`; e.g. `docs mpi`), `apt-packages` (e.g.
`libopenmpi-dev openmpi-bin`), `notebooks`, `gallery`, `xvfb` (run them under a virtual display, for
PyVista scenes), `pre-notebooks` (shell commands before the notebooks and gallery run, e.g.
compiling kernels), `pre-build` (shell commands before the build, e.g.
tree-d-3d's examples), `smoke-paths`, `deploy`, `deploy-branch` (default `devel`), `stable-branch`,
`python-version`, `node-version`, `project-dir`, `npm-lockfile`, `pyodide` (build the wheels of the
[live demos](#live-demos)), `full`, `nightly`, `full-pre-build`, `full-smoke-paths`.

A pull request into any branch but the release branch gets a light build. It runs only the
notebooks that the pull request changes, and the pages of the others have no outputs. It checks
only the `.html` files of `smoke-paths`. Put examples that take minutes in `full-pre-build`, which
a light build skips, and their pages in `full-smoke-paths`. Pushes and pull requests into the
release branch build everything, and so does every pull request with `full: true`. A light build
does not notice a change of the package that breaks a notebook: the push to `devel` does. A
notebook that only moves to another folder does not run.

With `nightly: true` and a schedule in the caller, a push to `devel` is short too. It runs only the
notebooks whose cells have changed, and shows the others with the outputs of their last run. The
scheduled run runs all of them:

```yaml
on:
  push: { branches: ["main", "devel"] }
  pull_request:
  schedule:
    - cron: "47 1 * * *"
  workflow_dispatch:
```

With `stable-branch: main`, a push to `main` or `devel` builds both branches and deploys the
release at `<owner>.github.io/<repo>/` and `devel` at `<repo>/dev/`. The header then has a
stable/dev switch to the same page in the other one, and the dev pages a notice that links to the
release. The workflow sets `DOCS_CHANNEL=stable|dev` for `defineDocs`, which moves the dev build to
`/<repo>/dev/` together with the links of its pages that are written as `/<repo>/...`. Both
branches must use a theme version that knows `DOCS_CHANNEL` (v0.3.0 or later) for the switch to
show on both; the smoke paths must exist in both builds.

The release branch (`stable-branch`, or `main`) and pull requests into it install the project with
`UV_NO_SOURCES`, so from PyPI only; every other build takes the devel branches the project lists
in `[tool.uv.sources]`.

### Renovate

The `renovate.json` that `maxpages-init` writes extends the theme's preset, which bumps the
theme in `docs/package.json` and the tag of the docs workflow in one pull request. On the major tag
(`#v0`, `@v0`) that is only needed for a new major:

```json
{
  "extends": ["config:recommended", "github>max-models/maxpages:renovate-preset"],
  "baseBranchPatterns": ["devel"]
}
```

## Working on the theme

`example/` is a small project (a package, two notebooks, a few pages) whose `docs/` uses the
theme from this checkout:

```sh
npm install                                  # the theme and the example, as one npm workspace
(cd example && uv sync --extra docs)         # Python for the notebooks and the API reference
npm run notebooks -w example/docs -- execute
npm run dev                                  # http://localhost:4321/maxpages/
npm test                                     # npm run test:js (vitest) and test:py (pytest, needs uv)
npm run check                                # astro check of the example site
```

`DOCS_CHANNEL=dev npm run build` builds the example as the dev site at `/maxpages/dev/`.

`npm run test:visual` compares screenshots of the example site (home, installation, gallery,
notebook and 404 page, light and dark, and a phone) with the ones in `tests/visual/screenshots/`,
and checks its pages and the search in both colour schemes with axe for WCAG 2.2 A and AA
(`tests/visual/accessibility.spec.ts`: contrast, names of links and buttons, landmarks; a failure
lists the elements). Playwright; CI runs both in `test_visual.yml`, after executing the notebooks and the example
scripts, so the figures and outputs in the screenshots are the real ones. Build the site that
way before the screenshots:

```sh
npm run notebooks -w example/docs -- execute
npm run gallery -w example/docs -- execute
npm run build
npm run test:visual
```

After a deliberate change of the look, `npm run test:visual -- --update-snapshots` writes new
images: look at them, and commit them with the change, so the review shows the difference.

The example site also has a [Style guide](example/docs/src/content/docs/development/styleguide.mdx)
and a [Troubleshooting](example/docs/src/content/docs/development/troubleshooting.md) page.

To try a change in a real project before a release, install the checkout into its `docs/` as a
copy, `npm install --install-links ../../maxpages` (rerun it after each change, and go
back to the tag afterwards). A plain `npm install ../../maxpages` symlinks the checkout
and does not build: the theme's dependencies (starlight-pydocs) then resolve from this
repository's `node_modules` instead of the project's.

## Branches, CI and releases

Work happens on `devel`; `main` holds the releases.

| Workflow | When | What |
|---|---|---|
| `test_pytest.yml` | push / pull request to `main` or `devel` | tests of the notebook and gallery tools |
| `test_vitest.yml` | push / pull request to `main` or `devel` | tests of `defineDocs`, the plugin and `maxpages-init` |
| `docs_site.yml` | push / pull request to `main` or `devel` | builds the example site with the reusable `docs.yml`; deploys it to <https://max-models.github.io/maxpages/> from `main` and to <https://max-models.github.io/maxpages/dev/> from `devel` |
| `release.yml` | push to `main` | tags `v<version>` from `package.json` and creates a GitHub release with generated notes, unless it exists already; moves the major tag (`v0`) and reruns the docs of the sites on it |
| `test_pyodide.yml` | push / pull request to `main` or `devel` | the reusable `pyodide.yml` on the example project and its live demo |
| `docs.yml` | called by the projects | the reusable docs build |
| `pyodide.yml` | called by the projects | the reusable Pyodide check |

To release: bump `version` in `package.json` on `devel`, merge `devel` into `main`. The release
workflow tags `vX.Y.Z`, moves the major tag (`v0`) to it and reruns the docs of every site whose
workflow uses `docs.yml@v0` (with a `DOCS_DISPATCH_TOKEN` secret: a token with actions write and
contents read on the sites; without it they pick the release up on their next push). Projects
need no bump: the reusable workflow installs the theme of its own major tag over the lockfile's
(`theme-ref`, `v0` by default; an exact tag pins a site, `""` uses the lockfile). Only a new major
(`v1`) is a bump in each project. A new project with a docs site goes
into `lib/projects.ts`, for the projects menu and the cross-references.
