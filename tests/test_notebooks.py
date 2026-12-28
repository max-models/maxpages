"""Tests of tools/notebooks.py: the MDX escaping and the conversion of a notebook into a page.

Run with `npm test` (needs uv) or `pytest tests` in an environment with nbformat.
"""

from __future__ import annotations

import base64
import importlib.util
import json
import shutil
import subprocess
import sys
from pathlib import Path

import nbformat
import pytest

_spec = importlib.util.spec_from_file_location(
    "notebooks", Path(__file__).parents[1] / "tools" / "notebooks.py"
)
notebooks = importlib.util.module_from_spec(_spec)
sys.modules["notebooks"] = notebooks  # dataclasses look the module up
_spec.loader.exec_module(notebooks)

PNG = base64.b64encode(b"\x89PNG\r\n\x1a\nfake").decode()
GIF = base64.b64encode(b"GIF89afake").decode()


def test_sanitize_html_drops_scripts_and_handlers():
    assert notebooks.sanitize_html('<div onclick="x()">a</div><script>alert(1)</script>') == "<div>a</div>"
    assert notebooks.sanitize_html('<a href="javascript:x">x</a>') == '<a href="x">x</a>'


@pytest.mark.parametrize(
    ("markdown", "expected"),
    [
        ("a {b} c", "a \\{b\\} c"),
        ("x < y", "x &lt; y"),
        ("keep $a_{i} < b$ math", "keep $a_{i} < b$ math"),
        ("keep `{code}`", "keep `{code}`"),
        ("```py\nd = {1: 2}\n```", "```py\nd = {1: 2}\n```"),
        (r"\(x^2\)", "$x^2$"),
        (r"\[x^2\]", "\n$$\nx^2\n$$\n"),
        # a display block that opens and closes on lines with other text
        ("$$a =\nb.$$\n\nafter", "$$\na =\nb.\n$$\n\nafter"),
        # a one-line display block on its own line
        ("x is\n\n$$y = 1$$\n\nz", "x is\n\n$$\ny = 1\n$$\n\nz"),
        # text after the closing $$ moves to the next line
        ("$$y = 1$$, so", "$$\ny = 1\n$$\n, so"),
        # inside a list item the block keeps the indentation
        ("- item\n\n  $$y = 1$$", "- item\n\n  $$\n  y = 1\n  $$"),
        # $$ in the middle of a sentence is left alone
        ("so $$y = 1$$ here", "so $$y = 1$$ here"),
        ("<br>", "<br />"),
        ('<span style="color: red">x</span>', "<span>x</span>"),
        ("a <!-- note --> b", "a  b"),
    ],
)
def test_sanitize_markdown(markdown, expected):
    assert notebooks.sanitize_markdown(markdown) == expected


def test_cell_hash_ignores_source_format(tmp_path):
    as_string = {
        "cells": [{"cell_type": "code", "source": "a = 1\nb = 2", "metadata": {}}]
    }
    as_lines = {
        "cells": [{"cell_type": "code", "source": ["a = 1\n", "b = 2"], "metadata": {}}]
    }
    (tmp_path / "a.ipynb").write_text(json.dumps(as_string))
    (tmp_path / "b.ipynb").write_text(json.dumps(as_lines))
    assert notebooks.cell_hash(tmp_path / "a.ipynb") == notebooks.cell_hash(
        tmp_path / "b.ipynb"
    )


@pytest.fixture
def project(tmp_path):
    """A repository with docs/ and guides/, configured through docs/package.json."""
    docs = tmp_path / "docs"
    docs.mkdir()
    (docs / "astro.config.mjs").write_text("")
    (docs / "package.json").write_text(
        json.dumps({"starlight-notebooks": {"source": "../guides"}})
    )
    (tmp_path / "guides").mkdir()
    return tmp_path


def write_notebook(path: Path, cells: list, **metadata) -> None:
    nb = nbformat.v4.new_notebook(cells=cells, metadata=metadata)
    nbformat.write(nb, path)


def run(project: Path, *argv: str, monkeypatch) -> None:
    monkeypatch.chdir(project / "docs")
    notebooks.main(list(argv))


def test_settings_from_package_json(project, monkeypatch):
    monkeypatch.chdir(project)  # finds docs/ from the repository root too
    monkeypatch.delenv("DOCS_MPI_RANKS", raising=False)
    args = notebooks.argparse.Namespace(
        docs=None, source=None, section=None, mpi_ranks=None
    )
    settings = notebooks.load_settings(args)
    assert settings.docs == (project / "docs").resolve()
    assert settings.source == (project / "guides").resolve()
    assert settings.section == "guides"
    assert settings.mpi_ranks == 1
    monkeypatch.setenv("DOCS_MPI_RANKS", "4")
    assert notebooks.load_settings(args).mpi_ranks == 4
    args.mpi_ranks = 2  # the command line wins
    assert notebooks.load_settings(args).mpi_ranks == 2


def test_convert_executed_notebook(project, monkeypatch):
    v4 = nbformat.v4
    cells = [
        v4.new_markdown_cell(
            "# The *title*\n\nA description that is long enough to be used."
        ),
        v4.new_code_cell(
            "print(1)\nprint(2)",
            outputs=[
                v4.new_output("stream", name="stdout", text="1\n"),
                v4.new_output("stream", name="stdout", text="2\n"),
            ],
        ),
        v4.new_code_cell(
            "plot()",
            metadata={"tags": ["fold-input"]},
            outputs=[
                v4.new_output("display_data", data={"image/png": PNG}),
                v4.new_output("display_data", data={"image/gif": GIF}),
            ],
        ),
        v4.new_code_cell(
            "table()",
            outputs=[
                v4.new_output(
                    "execute_result",
                    data={"text/html": "<table></table>", "text/plain": "t"},
                ),
            ],
        ),
        v4.new_code_cell("secret()", metadata={"tags": ["remove-cell"]}),
        v4.new_code_cell(
            "boom()",
            outputs=[
                v4.new_output(
                    "error",
                    ename="ValueError",
                    evalue="boom",
                    traceback=["ValueError: boom"],
                ),
            ],
        ),
    ]
    source = project / "guides" / "my_guide.ipynb"
    write_notebook(source, cells, docs_order=7)
    # an "executed" copy in the cache, as `execute` leaves it
    cache = project / "docs" / ".cache" / "notebooks"
    cache.mkdir(parents=True)
    write_notebook(cache / "my-guide.ipynb", cells)
    stale = project / "docs" / "src" / "content" / "docs" / "guides" / "deleted.mdx"
    stale.parent.mkdir(parents=True)
    stale.write_text("")
    stale_public = project / "docs" / "public" / "guides" / "deleted"
    stale_public.mkdir(parents=True)
    (stale_public / "1.html").write_text("")

    with pytest.raises(SystemExit):  # the uncaught error in the last cell
        run(project, "convert", "--strict", monkeypatch=monkeypatch)

    page = (stale.parent / "my-guide.mdx").read_text()
    assert not stale.exists() and not stale_public.exists()
    assert 'title: "The title"' in page
    assert 'description: "A description that is long enough to be used."' in page
    assert "  order: 7" in page
    assert (
        "import NotebookHeader from '@max-models/maxpages/components/NotebookHeader.astro';"
        in page
    )
    assert "import NotebookImage from" in page and "import RawHtml from" in page
    assert '<NotebookHeader download="/guides/my-guide/my_guide.ipynb"' in page
    assert 'status="executed"' in page
    assert "```text\n1\n2\n```" in page  # the two prints are one block
    assert (
        "<details>\n<summary>Show code</summary>\n\n```python\nplot()\n```\n\n</details>"
        in page
    )
    assert '<NotebookImage src="/guides/my-guide/1.png" />' in page
    assert '<NotebookImage src="/guides/my-guide/2.gif" />' in page
    assert '<RawHtml html={"<table></table>"} />' in page
    assert "secret()" not in page
    public = project / "docs" / "public" / "guides" / "my-guide"
    assert sorted(p.name for p in public.iterdir()) == [
        "1.png",
        "2.gif",
        "my_guide.ipynb",
    ]


SCENE_HTML = ["<!DOCTYPE html>\n", "<html><body>vtk.js scene</body></html>\n"]


def test_pyvista_scene(project, monkeypatch):
    v4 = nbformat.v4
    scene = v4.new_output(
        "display_data",
        data={"text/html": SCENE_HTML, "image/png": PNG, "text/plain": "<Scene>"},
        metadata={"pyvista-scene": {"alt": 'A "torus" {with} braces'}},
    )
    titled = v4.new_output(
        "execute_result",
        data={"text/html": "<html>second</html>", "image/png": PNG},
        metadata={"pyvista-scene": {"title": "Field lines"}},
    )
    cells = [
        v4.new_markdown_cell("# Scenes"),
        v4.new_code_cell(
            "plot()", outputs=[v4.new_output("display_data", data={"image/png": PNG})]
        ),
        v4.new_code_cell("scene(plotter)", outputs=[scene, titled]),
        v4.new_code_cell(
            "table()",
            outputs=[
                v4.new_output("display_data", data={"text/html": "<table></table>"})
            ],
        ),
    ]
    write_notebook(project / "guides" / "scenes.ipynb", cells)
    cache = project / "docs" / ".cache" / "notebooks"
    cache.mkdir(parents=True)
    write_notebook(cache / "scenes.ipynb", cells)
    run(project, "convert", monkeypatch=monkeypatch)

    content = project / "docs" / "src" / "content" / "docs" / "guides"
    page = (content / "scenes.mdx").read_text()
    assert (
        "import PyVistaScene from '@max-models/maxpages/components/PyVistaScene.astro';"
        in page
    )
    assert (
        '<PyVistaScene src="/guides/scenes/2.html" image="/guides/scenes/2.png" '
        'alt={"A \\"torus\\" {with} braces"} />' in page
    )
    assert (
        '<PyVistaScene src="/guides/scenes/3.html" image="/guides/scenes/3.png" '
        'alt={"Field lines"} title={"Field lines"} />' in page
    )
    assert "vtk.js scene" not in page  # the scene is a file, not inlined
    assert '<RawHtml html={"<table></table>"} />' in page  # other HTML still is
    public = project / "docs" / "public" / "guides" / "scenes"
    assert sorted(p.name for p in public.iterdir()) == [
        "1.png",
        "2.html",
        "2.png",
        "3.html",
        "3.png",
        "scenes.ipynb",
    ]
    assert (public / "2.html").read_text() == "".join(SCENE_HTML)
    assert (public / "2.png").read_bytes() == base64.b64decode(PNG)

    # a later conversion without the scenes leaves none of their files behind
    cells[2] = v4.new_code_cell("scene(plotter)")
    write_notebook(project / "guides" / "scenes.ipynb", cells)
    write_notebook(cache / "scenes.ipynb", cells)
    run(project, "convert", monkeypatch=monkeypatch)
    assert "PyVistaScene" not in (content / "scenes.mdx").read_text()
    assert sorted(p.name for p in public.iterdir()) == ["1.png", "scenes.ipynb"]


def test_plotly_figure(project, monkeypatch):
    v4 = nbformat.v4
    spec = {"data": [{"type": "scatter", "x": [0, 1], "y": [1, 2]}], "layout": {}}
    tagged = v4.new_output(
        "display_data",
        data={
            "application/vnd.plotly.v1+json": spec,
            "text/html": "<div>inline-plotly-html</div>",
            "text/plain": "<Plotly figure>",
        },
        metadata={"plotly-figure": {"title": "Density *profile*"}},
    )
    plain = v4.new_output(
        "execute_result",
        data={"application/vnd.plotly.v1+json": spec, "text/html": "<div></div>"},
    )
    cells = [
        v4.new_markdown_cell("# Figures"),
        v4.new_code_cell("plot(backend='plotly')", outputs=[tagged]),
        v4.new_code_cell("fig.show()", outputs=[plain]),
    ]
    write_notebook(project / "guides" / "figures.ipynb", cells)
    cache = project / "docs" / ".cache" / "notebooks"
    cache.mkdir(parents=True)
    write_notebook(cache / "figures.ipynb", cells)
    run(project, "convert", monkeypatch=monkeypatch)

    page = (
        project / "docs" / "src" / "content" / "docs" / "guides" / "figures.mdx"
    ).read_text()
    assert (
        "import PlotlyFigure from '@max-models/maxpages/components/PlotlyFigure.astro';"
        in page
    )
    assert '<PlotlyFigure src="/guides/figures/1.plotly.json" />' in page
    assert '<PlotlyFigure src="/guides/figures/2.plotly.json" />' in page
    assert "Density" in page and "profile" in page
    assert "inline-plotly-html" not in page  # not inlined as HTML
    public = project / "docs" / "public" / "guides" / "figures"
    assert json.loads((public / "1.plotly.json").read_text()) == spec


def test_grid_thumbnail_of_a_plotly_figure(project, monkeypatch):
    """A notebook whose figures are Plotly outputs has its first one as the card's picture."""
    v4 = nbformat.v4
    guides = project / "guides"
    write_notebook(
        guides / "index.ipynb",
        [
            v4.new_markdown_cell("# Guides"),
            v4.new_markdown_cell("The list:", metadata={"tags": ["notebook-grid"]}),
        ],
    )
    spec = {"data": [{"type": "scatter", "x": [0, 1], "y": [1, 2]}], "layout": {}}
    cells = [
        v4.new_markdown_cell("# Interactive\n\nOnly Plotly figures."),
        v4.new_code_cell(
            "fig.show()",
            outputs=[
                v4.new_output(
                    "display_data", data={"application/vnd.plotly.v1+json": spec}
                )
            ],
        ),
        v4.new_code_cell(
            "plot()",
            outputs=[v4.new_output("display_data", data={"image/png": PNG})],
        ),
    ]
    write_notebook(guides / "interactive.ipynb", cells)
    cache = project / "docs" / ".cache" / "notebooks"
    cache.mkdir(parents=True)
    write_notebook(cache / "interactive.ipynb", cells)
    run(project, "convert", monkeypatch=monkeypatch)
    page = (
        project / "docs" / "src" / "content" / "docs" / "guides" / "index.mdx"
    ).read_text()
    (item,) = _grid_items(page)
    # the first figure, the Plotly one, drawn as a thumbnail by PlotlyFigure
    assert item["thumbnail"] == {
        "kind": "plotly",
        "src": "/guides/interactive/1.plotly.json",
    }


def test_pyvista_scene_without_picture(project, monkeypatch):
    v4 = nbformat.v4
    cells = [
        v4.new_code_cell(
            "scene(plotter)",
            outputs=[
                v4.new_output(
                    "display_data",
                    data={"text/html": "<html></html>"},
                    metadata={"pyvista-scene": {}},
                )
            ],
        )
    ]
    write_notebook(project / "guides" / "bare.ipynb", cells)
    cache = project / "docs" / ".cache" / "notebooks"
    cache.mkdir(parents=True)
    write_notebook(cache / "bare.ipynb", cells)
    run(project, "convert", monkeypatch=monkeypatch)
    page = (
        project / "docs" / "src" / "content" / "docs" / "guides" / "bare.mdx"
    ).read_text()
    assert '<PyVistaScene src="/guides/bare/1.html" alt={"A 3-D scene"} />' in page
    assert (project / "docs" / "public" / "guides" / "bare" / "1.html").exists()


def test_list(project, monkeypatch, capsys):
    v4 = nbformat.v4
    for name in ("index", "b_second", "a_first"):
        write_notebook(project / "guides" / f"{name}.ipynb", [v4.new_code_cell("1")])
    run(project, "list", monkeypatch=monkeypatch)
    assert json.loads(capsys.readouterr().out) == ["index", "a-first", "b-second"]


def test_list_changed(project, monkeypatch, capsys):
    def git(*argv: str) -> None:
        identity = ["-c", "user.name=test", "-c", "user.email=test@example.com"]
        subprocess.run(["git", "-C", project, *identity, *argv], check=True)

    v4 = nbformat.v4
    for name in ("same", "edited", "deleted"):
        write_notebook(project / "guides" / f"{name}.ipynb", [v4.new_code_cell("1")])
    write_notebook(project / "guides" / "moved.ipynb", [v4.new_code_cell("3")])
    write_notebook(project / "guides" / "moved_edited.ipynb", [v4.new_code_cell("4")])
    git("init", "-q")
    git("add", ".")
    git("commit", "-qm", "base")
    write_notebook(project / "guides" / "edited.ipynb", [v4.new_code_cell("2")])
    (project / "guides" / "sub").mkdir()
    write_notebook(project / "guides" / "sub" / "A new.ipynb", [v4.new_code_cell("1")])
    (project / "guides" / "deleted.ipynb").unlink()
    (project / "guides" / "moved.ipynb").rename(project / "guides/sub/moved.ipynb")
    (project / "guides" / "moved_edited.ipynb").unlink()
    write_notebook(project / "guides/sub/moved_edited.ipynb", [v4.new_code_cell("5")])
    git("add", ".")
    git("commit", "-qm", "change")
    run(project, "list", "--changed", "HEAD^1", monkeypatch=monkeypatch)
    assert json.loads(capsys.readouterr().out) == [
        "a-new",
        "edited",
        "moved-edited",
    ]
    run(project, "list", "--changed", "HEAD", monkeypatch=monkeypatch)
    assert json.loads(capsys.readouterr().out) == []


def test_list_stale(project, monkeypatch, capsys):
    v4 = nbformat.v4
    guides, runs = project / "guides", project / "runs"
    runs.mkdir()
    for name in ("run", "edited", "failed", "never"):
        write_notebook(guides / f"{name}.ipynb", [v4.new_code_cell("1")])
        if name != "never":
            shutil.copy(guides / f"{name}.ipynb", runs)
    (runs / "failed.error").write_text("ValueError")
    write_notebook(guides / "edited.ipynb", [v4.new_code_cell("2")])
    run(project, "list", "--stale", str(runs), monkeypatch=monkeypatch)
    assert json.loads(capsys.readouterr().out) == ["edited", "failed", "never"]
    run(project, "list", "--stale", str(project / "none"), monkeypatch=monkeypatch)
    assert len(json.loads(capsys.readouterr().out)) == 4


def test_execute_only(project, monkeypatch):
    v4 = nbformat.v4
    for name in ("one", "two"):
        write_notebook(project / "guides" / f"{name}.ipynb", [v4.new_code_cell("1")])
    executed = []

    def fake_execute(path, target, timeout, nranks):
        target.parent.mkdir(parents=True, exist_ok=True)
        executed.append(path.stem)

    monkeypatch.setattr(notebooks, "execute_notebook", fake_execute)
    run(project, "execute", "--only", "two", monkeypatch=monkeypatch)
    assert executed == ["two"]
    with pytest.raises(SystemExit, match="no notebooks three"):
        run(project, "execute", "--only", "three", monkeypatch=monkeypatch)


@pytest.mark.parametrize(
    ("metadata", "expected"), [({}, 600), ({"docs_timeout": 3600}, 3600)]
)
def test_execute_timeout_per_notebook(tmp_path, monkeypatch, metadata, expected):
    import types

    source = tmp_path / "slow.ipynb"
    write_notebook(source, [nbformat.v4.new_code_cell("1")], **metadata)
    timeouts = []

    class FakeClient:
        def __init__(self, nb, *, timeout, **kwargs):
            timeouts.append(timeout)

        def execute(self):
            pass

    # nbclient itself is not needed: execute_notebook imports NotebookClient from it
    fake = types.SimpleNamespace(NotebookClient=FakeClient)
    monkeypatch.setitem(sys.modules, "nbclient", fake)
    monkeypatch.setattr(notebooks, "_kernel_manager", lambda nranks: None)
    notebooks.execute_notebook(source, tmp_path / "out" / "slow.ipynb", 600, 1)
    assert timeouts == [expected]


def test_changed_notebook_is_not_run(project, monkeypatch):
    v4 = nbformat.v4
    source = project / "guides" / "index.ipynb"
    cache = project / "docs" / ".cache" / "notebooks"
    cache.mkdir(parents=True)
    write_notebook(cache / "index.ipynb", [v4.new_code_cell("a = 1")])
    write_notebook(source, [v4.new_code_cell("a = 2")], guide={"order": 3})
    run(project, "convert", monkeypatch=monkeypatch)
    page = (
        project / "docs" / "src" / "content" / "docs" / "guides" / "index.mdx"
    ).read_text()
    assert 'status="not run"' in page
    assert "  order: 3" in page  # the older `guide.order` metadata
    with pytest.raises(SystemExit):
        run(project, "convert", "--strict", monkeypatch=monkeypatch)


def test_notebooks_in_subdirectories(project, monkeypatch):
    v4 = nbformat.v4
    guides = project / "guides"
    (guides / "drawing").mkdir()
    (guides / "drawing" / ".ipynb_checkpoints").mkdir()
    write_notebook(
        guides / "drawing" / "b_paths.ipynb", [v4.new_markdown_cell("# Paths")]
    )
    write_notebook(
        guides / "drawing" / ".ipynb_checkpoints" / "b_paths-checkpoint.ipynb", []
    )
    write_notebook(guides / "a_intro.ipynb", [v4.new_markdown_cell("# Intro")])
    run(project, "convert", monkeypatch=monkeypatch)
    content = project / "docs" / "src" / "content" / "docs" / "guides"
    # with no index notebook, an index page with the grid of the notebooks
    assert sorted(p.name for p in content.iterdir()) == [
        "a-intro.mdx",
        "b-paths.mdx",
        "index.mdx",
    ]
    grid = (content / "index.mdx").read_text()
    assert 'title: "Guides"' in grid
    assert '"group": "Drawing"' in grid and '"href": "/guides/b-paths/"' in grid
    page = (content / "b-paths.mdx").read_text()
    assert (
        '<NotebookHeader download="/guides/b-paths/b_paths.ipynb" source="guides/drawing/b_paths.ipynb"'
        in page
    )
    assert "  order: 2" in page  # sorted by file name across the directories

    # two notebooks that would be the same page
    write_notebook(guides / "a-intro.ipynb", [])
    (guides / "a_intro.ipynb").rename(guides / "drawing" / "a_intro.ipynb")
    with pytest.raises(SystemExit, match="would both be the page a-intro"):
        run(project, "convert", monkeypatch=monkeypatch)


def _film(value: float) -> dict:
    """A Plotly film that tools/film.py draws."""
    scale = [[0, "#000000"], [1, "#ffffff"]]
    z = [[0.0, value], [value, 0.0]]
    trace = {"type": "heatmap", "z": z, "zmin": 0, "zmax": 1, "colorscale": scale}
    return {"data": [trace], "layout": {}, "frames": [{"data": [trace]}, {"data": [{**trace, "z": [[value, 0.0], [0.0, value]]}]}]}


def _cell(data: dict, **metadata) -> dict:
    v4 = nbformat.v4
    return v4.new_code_cell("show()", metadata=metadata, outputs=[v4.new_output("display_data", data=data)])


def test_categories_and_showcase(project, monkeypatch):
    v4 = nbformat.v4
    docs, guides = project / "docs", project / "guides"
    groups = {
        "showcase": {"description": "Films."},
        "solvers": {"label": "Solvers", "description": "Poisson.", "lead": True},
    }
    (docs / "package.json").write_text(
        json.dumps({"starlight-notebooks": {"source": "../guides", "groups": groups}})
    )
    cache = docs / ".cache" / "notebooks"
    cache.mkdir(parents=True)
    film = {"application/vnd.plotly.v1+json": _film(1.0)}
    for name, cells in {
        "cut_cells/disc": [],
        "solvers/lu": [_cell({"image/png": PNG}), _cell({"image/png": PNG}, tags=["thumbnail", "remove-cell"])],
        "intro": [],
        # the film is the picture of the card, not the figure before it
        "showcase/fluids/jet": [_cell({"image/png": PNG}), _cell(film)],
    }.items():
        path = guides / f"{name}.ipynb"
        path.parent.mkdir(parents=True, exist_ok=True)
        cells = [v4.new_markdown_cell(f"# {path.stem}"), *cells]
        write_notebook(path, cells)
        write_notebook(cache / path.name, cells)
    run(project, "convert", monkeypatch=monkeypatch)

    written = json.loads((docs / ".cache" / "catalog" / "guides.json").read_text())
    # the ungrouped first, then the order of package.json, then the folders by name
    assert [group["key"] for group in written["groups"]] == ["", "solvers", "cut_cells", "showcase/fluids"]
    assert [group["label"] for group in written["groups"]] == ["", "Solvers", "Cut cells", "Fluids"]
    assert [group["key"] for group in written["groups"] if group.get("lead")] == ["solvers"]
    assert written["showcase"] == "Films."
    cards = {card["title"]: card for card in written["items"]}
    assert cards["jet"]["thumbnail"]["src"] == "/guides/jet/film.webp"
    assert cards["lu"]["thumbnail"] == {"kind": "png", "src": "/guides/lu/thumbnail.png"}
    assert (docs / "public" / "guides" / "jet" / "film-still.webp").exists()

    # the index page has the categories, without the showcase
    page = (docs / "src" / "content" / "docs" / "guides" / "index.mdx").read_text()
    assert [item["title"] for item in _grid_items(page)] == ["intro", "lu", "disc"]
    assert '"description": "Poisson."' in page

    run(project, "clean", monkeypatch=monkeypatch)
    assert not (docs / ".cache" / "catalog" / "guides.json").exists()


def test_a_film_that_is_not_drawn_leaves_its_first_frame(project, monkeypatch):
    spec = {"data": [{"type": "scatter3d"}], "layout": {"sliders": [{}], "title": "t"}, "frames": [{}, {}]}
    cells = [nbformat.v4.new_markdown_cell("# T"), _cell({"application/vnd.plotly.v1+json": spec})]
    write_notebook(project / "guides" / "t.ipynb", cells)
    cache = project / "docs" / ".cache" / "notebooks"
    cache.mkdir(parents=True)
    write_notebook(cache / "t.ipynb", cells)
    run(project, "convert", monkeypatch=monkeypatch)
    (card,) = json.loads((cache.parent / "catalog" / "guides.json").read_text())["items"]
    assert card["thumbnail"] == {"kind": "plotly", "src": "/guides/t/1-still.plotly.json"}
    still = json.loads((project / "docs" / "public" / "guides" / "t" / "1-still.plotly.json").read_text())
    assert still == {"data": [{"type": "scatter3d"}], "layout": {"title": "t"}}


@pytest.mark.parametrize(
    ("markdown", "expected"),
    [
        ("`exchange_halos` with `{h}` *cells*", "exchange_halos with {h} cells"),
        (r"solves $-\nabla^2 \phi = f$", "solves -∇² φ = f"),
        (r"a tensor $\mathsf{K}$, $\Omega_{x}$, $10^{-3}$", "a tensor K, Ωx, 10⁻³"),
        ("a [link](/x/) and $$y$$", "a link and"),
    ],
)
def test_plain_text_of_a_card(markdown, expected):
    assert notebooks._plain(markdown) == expected


def test_fold_output(project, monkeypatch):
    v4 = nbformat.v4
    cells = [
        v4.new_code_cell(
            "print(fig)",
            metadata={
                "tags": ["hide-input", "fold-output"],
                "fold_summary": "TikZ <code>",
            },
            outputs=[
                v4.new_output("stream", name="stdout", text="\\begin{tikzpicture}\n")
            ],
        ),
        v4.new_code_cell(
            "print(1)",
            metadata={"tags": ["fold-output"]},
            outputs=[v4.new_output("stream", name="stdout", text="1\n")],
        ),
        v4.new_code_cell(
            "x = 1", metadata={"tags": ["fold-output"]}
        ),  # no output, no box
    ]
    write_notebook(project / "guides" / "folded.ipynb", cells)
    run(project, "convert", monkeypatch=monkeypatch)
    page = (
        project / "docs" / "src" / "content" / "docs" / "guides" / "folded.mdx"
    ).read_text()
    assert "print(fig)" not in page
    assert (
        "<details>\n<summary>TikZ &lt;code></summary>\n\n```text\n\\begin{tikzpicture}\n```\n\n</details>"
        in page
    )
    assert (
        "```python\nprint(1)\n```\n\n<details>\n<summary>Show output</summary>\n\n```text\n1\n```\n\n</details>"
        in page
    )
    assert page.count("<details>") == 2


def _grid_items(page: str) -> list[dict]:
    start = page.index("<GalleryGrid items={") + len("<GalleryGrid items={")
    return json.JSONDecoder().raw_decode(page, start)[0]


def test_grid_on_the_index_notebook(project, monkeypatch):
    v4 = nbformat.v4
    guides = project / "guides"
    write_notebook(
        guides / "index.ipynb",
        [
            v4.new_markdown_cell("# Guides\n\nAll of them."),
            v4.new_markdown_cell("The list:", metadata={"tags": ["notebook-grid"]}),
            v4.new_markdown_cell("After the grid."),
        ],
    )
    plot = [
        v4.new_markdown_cell("# Plotting\n\nA plot of something interesting."),
        v4.new_code_cell(
            "plot()",
            outputs=[v4.new_output("display_data", data={"image/png": PNG})],
        ),
    ]
    write_notebook(guides / "plotting.ipynb", plot, docs_order=1)
    write_notebook(
        guides / "basics.ipynb", [v4.new_markdown_cell("# Basics")], docs_order=2
    )
    cache = project / "docs" / ".cache" / "notebooks"
    cache.mkdir(parents=True)
    write_notebook(cache / "plotting.ipynb", plot)
    run(project, "convert", monkeypatch=monkeypatch)
    content = project / "docs" / "src" / "content" / "docs" / "guides"
    page = (content / "index.mdx").read_text()
    assert "import GalleryGrid from" in page
    assert (
        page.index("The list:")
        < page.index("<GalleryGrid")
        < page.index("After the grid.")
    )
    assert 'filter={false} filterLabel="Filter notebooks…"' in page
    items = _grid_items(page)
    # in sidebar order, the first image as the thumbnail
    assert [item["title"] for item in items] == ["Plotting", "Basics"]
    assert items[0]["summary"] == "A plot of something interesting."
    assert items[0]["thumbnail"] == {"kind": "png", "src": "/guides/plotting/1.png"}
    assert items[0]["placeholder"] == ""
    assert items[1]["thumbnail"] is None and items[1]["placeholder"] == "not run"

    # without the tag, at the end; with "grid": false, none
    write_notebook(guides / "index.ipynb", [v4.new_markdown_cell("# Guides")])
    run(project, "convert", monkeypatch=monkeypatch)
    assert (
        (content / "index.mdx")
        .read_text()
        .rstrip()
        .endswith('filterLabel="Filter notebooks…" />')
    )
    (project / "docs" / "package.json").write_text(
        json.dumps({"starlight-notebooks": {"source": "../guides", "grid": False}})
    )
    run(project, "convert", monkeypatch=monkeypatch)
    assert "GalleryGrid" not in (content / "index.mdx").read_text()


def test_no_generated_index_next_to_a_hand_written_one(project, monkeypatch):
    content = project / "docs" / "src" / "content" / "docs" / "guides"
    content.mkdir(parents=True)
    (content / "index.md").write_text("---\ntitle: Guides\n---\n")
    write_notebook(project / "guides" / "a.ipynb", [])
    run(project, "convert", monkeypatch=monkeypatch)
    assert sorted(p.name for p in content.iterdir()) == ["a.mdx", "index.md"]


def test_launch_buttons_off_under_mpi_or_metadata(project, monkeypatch):
    guides = project / "guides"
    write_notebook(guides / "plain.ipynb", [])
    write_notebook(guides / "opted_out.ipynb", [], docs_launch=False)
    run(project, "convert", monkeypatch=monkeypatch)
    content = project / "docs" / "src" / "content" / "docs" / "guides"
    assert "launch={false}" not in (content / "plain.mdx").read_text()
    assert "launch={false}" in (content / "opted-out.mdx").read_text()
    run(project, "convert", "--mpi-ranks", "2", monkeypatch=monkeypatch)
    assert "launch={false}" in (content / "plain.mdx").read_text()


def test_blockquotes_survive():
    assert notebooks.sanitize_markdown("> **Note** a {b} if x < 1\n> > nested") == (
        "> **Note** a \\{b\\} if x &lt; 1\n> > nested"
    )


@pytest.mark.parametrize(
    ("text", "short"),
    [
        ("One. Two.", "One. Two."),
        ("A fire starts. " + "It burns " * 20 + "on.", "A fire starts."),
        ("Shown in Fig. 2 by J. Smith et al. (1984) " + "x " * 50 + "end. More text.", "Shown in Fig. 2 by J. Smith et al. (1984) " + "x " * 50 + "end."),
        ("word, " * 60, "word, " * 32 + "word…"),
    ],
)
def test_summaries_end_with_a_sentence(text, short):
    assert notebooks._shortened(text.strip()) == short
