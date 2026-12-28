"""Tests of tools/film.py: the small loops drawn from Plotly films and GIFs."""

from __future__ import annotations

import base64
import io
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).parents[1] / "tools"))
import film

SCALE = [[0, "rgb(0, 0, 0)"], [1, "#ff0000"]]


def heatmap(z, **trace) -> dict:
    return {"type": "heatmap", "z": z, "zmin": 0, "zmax": 1, "colorscale": SCALE, **trace}


def figure(frames: int = 3, **layout) -> dict:
    """A red cell that moves from the lower left to the lower right over a black ground."""
    zs = [[[float(i == column) for i in range(frames)], [0.0] * frames] for column in range(frames)]
    return {
        "data": [heatmap(zs[0])],
        "layout": {"yaxis": {"scaleanchor": "x"}, **layout},
        "frames": [{"data": [{"z": z}], "traces": [0]} for z in zs],
    }


def pictures(webp: bytes) -> list[np.ndarray]:
    loop = Image.open(io.BytesIO(webp))
    result = []
    for index in range(loop.n_frames):
        loop.seek(index)
        result.append(np.asarray(loop.convert("RGB")).astype(int))
    return result


def test_the_frames_are_drawn_with_y_upwards():
    drawn = film.draw_plotly(figure())
    frames = pictures(drawn.webp)
    assert len(frames) == 3
    assert drawn.aspect == pytest.approx(1.5, abs=0.01)  # 3 x 2 cells
    height, width, _ = frames[0].shape
    assert width == film.SIZE
    for column, picture in enumerate(frames):
        reds = [picture[height * 3 // 4, width * (2 * i + 1) // 6, 0] for i in range(3)]
        assert int(np.argmax(reds)) == column and max(reds) > 200
        assert picture[height // 4, :, 0].max() < 60  # the upper row stays black


def test_binary_arrays_colour_axes_and_holes():
    z = np.array([[1.0, np.nan]], dtype="<f4")
    spec = figure(coloraxis={"cmin": 0, "cmax": 1, "colorscale": SCALE}, plot_bgcolor="#0000ff")
    packed = {"bdata": base64.b64encode(z.tobytes()).decode(), "dtype": "f4", "shape": "1, 2"}
    spec["data"] = [{"type": "heatmap", "coloraxis": "coloraxis", "z": packed}]
    spec["frames"] = [{"data": [{"z": packed}]}] * 2
    picture = pictures(film.draw_plotly(spec).webp)[0]
    middle = picture.shape[0] // 2
    assert picture[middle, 60, 0] > 200 and picture[middle, 60, 2] < 60
    assert picture[middle, -60, 2] > 200 and picture[middle, -60, 0] < 60


def test_a_frame_can_move_the_axes():
    spec = figure()
    spec["layout"]["xaxis"] = {"range": [-0.5, 2.5]}
    spec["layout"]["yaxis"]["range"] = [-0.5, 1.5]
    spec["frames"] = [{}, {"layout": {"xaxis": {"range": [-0.4, 0.4]}, "yaxis": {"range": [-0.4, 0.4]}}}]
    first, zoomed = pictures(film.draw_plotly(spec).webp)
    assert (first[..., 0] > 200).mean() < 0.3
    assert (zoomed[..., 0] > 200).mean() > 0.95


def test_lines_have_gaps():
    spec = {
        "data": [{"type": "scatter", "x": [0, 1, None, 2, 3], "y": [0, 0, None, 0, 0], "line": {"color": "black"}}],
        "layout": {"yaxis": {"range": [-1, 1]}},
        "frames": [{}, {}],
    }
    picture = pictures(film.draw_plotly(spec).webp)[0]
    row = picture[picture.shape[0] // 2 - 1 : picture.shape[0] // 2 + 2].min(axis=(0, 2))
    assert row[60] < 120 and row[-60] < 120 and row[len(row) // 2] > 200


def test_long_films_are_thinned():
    assert len(pictures(film.draw_plotly(figure(frames=70, yaxis={})).webp)) <= film.FRAMES


@pytest.mark.parametrize(
    "change",
    [
        {"data": [{"type": "scatter3d"}]},
        {"layout": {"xaxis2": {}}},
        {"layout": {"xaxis": {"type": "log"}}},
        {"frames": []},
        {"data": [heatmap([[1.0, 0.0]], colorscale="Viridis")]},
    ],
)
def test_what_it_does_not_draw(change):
    assert film.film_of_plotly({**figure(), **change}) is None


def test_gif_and_cache(tmp_path, monkeypatch):
    buffer = io.BytesIO()
    colours = [Image.new("RGB", (1000, 500), color) for color in ("red", "green", "blue")]
    colours[0].save(buffer, "GIF", save_all=True, append_images=colours[1:])
    first = film.film_of_gif(buffer.getvalue(), tmp_path)
    assert first.whole and not film.draw_plotly(figure()).whole
    assert first.aspect == 2 and len(pictures(first.webp)) == 3
    monkeypatch.setattr(film, "draw_gif", None)  # the second time comes from the cache
    assert film.film_of_gif(buffer.getvalue(), tmp_path) == first
    single = io.BytesIO()
    colours[0].save(single, "GIF")
    monkeypatch.undo()
    assert film.film_of_gif(b"GIF89afake") is None
    assert film.film_of_gif(single.getvalue()) is None


def test_written_next_to_the_page(tmp_path):
    thumbnail = film.draw_plotly(figure()).write(tmp_path / "page", "/examples/page")
    assert thumbnail["src"] == "/examples/page/film.webp" and thumbnail["kind"] == "film"
    assert (tmp_path / "page" / "film.webp").exists() and (tmp_path / "page" / "film-still.webp").exists()
