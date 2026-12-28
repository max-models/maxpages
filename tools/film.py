"""Small looping pictures of animations, for the cards of the showcase and the home page.

An interactive film (a Plotly figure with frames) is tens of megabytes: a page of them cannot load
them all. ``film_of_plotly`` draws the frames of a film made of heatmaps and lines, without axes, into
an animated WebP of a few hundred kilobytes; ``film_of_gif`` does the same to a GIF. Both return None
for what they cannot draw (3-D, several subplots, logarithmic axes, a named colour scale, no Pillow
or NumPy), and the card then shows a still.
"""

from __future__ import annotations

import base64
import hashlib
import io
import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

SIZE = 480  # the longer side, pixels
FRAMES = 48  # at most; more are thinned out
LOOP = 6000  # milliseconds for the whole film, within FRAME_TIMES per frame
FRAME_TIMES = (60, 160)
BYTES = 700_000  # above it the film is written again in a lower quality
OVERSAMPLE = 2
VERSION = "3"  # part of the cache key: raise it when the drawing changes


@dataclass
class Film:
    """An animated WebP, a still of it, and how to place it in a card."""

    webp: bytes
    poster: bytes
    aspect: float
    ground: str  # the mean colour of its edges, for the space beside it
    whole: bool = False  # a drawn plot with its axes, which a card must not crop

    def write(self, directory: Path, url: str) -> dict:
        """Write ``film.webp`` and ``film-still.webp`` into ``directory``; the thumbnail of a card."""
        directory.mkdir(parents=True, exist_ok=True)
        (directory / "film.webp").write_bytes(self.webp)
        (directory / "film-still.webp").write_bytes(self.poster)
        return {
            "kind": "film",
            "src": f"{url}/film.webp",
            "poster": f"{url}/film-still.webp",
            "aspect": round(self.aspect, 3),
            "ground": self.ground,
            "whole": self.whole,
        }


class Unsupported(Exception):
    """A figure this module does not draw."""


def _array(value: Any):
    """A Plotly array: a list, or base64 ``bdata`` with ``dtype`` and ``shape``."""
    import numpy as np

    if value is None:
        return None
    if isinstance(value, dict):
        data = np.frombuffer(base64.b64decode(value["bdata"]), dtype=value["dtype"])
        if "shape" in value:
            shape = value["shape"]
            if isinstance(shape, str):
                shape = [int(n) for n in shape.split(",")]
            data = data.reshape(shape)
        return data.astype(float)
    try:
        return np.array(value, dtype=float)  # None becomes nan
    except (TypeError, ValueError) as error:
        raise Unsupported("dates or categories") from error


def _color(text: str) -> tuple[float, float, float, float]:
    text = text.strip().lower()
    if text in ("white", "black"):
        return (255, 255, 255, 1) if text == "white" else (0, 0, 0, 1)
    if match := re.fullmatch(r"#([0-9a-f]{3}|[0-9a-f]{6})", text):
        digits = match.group(1)
        if len(digits) == 3:
            digits = "".join(2 * digit for digit in digits)
        return (*(int(digits[i : i + 2], 16) for i in (0, 2, 4)), 1)
    if match := re.fullmatch(r"rgba?\(([^)]*)\)", text):
        parts = [float(part) for part in match.group(1).split(",")]
        return (*parts[:3], parts[3] if len(parts) > 3 else 1)
    raise Unsupported(f"the colour {text}")


def _edges(centres, count: int):
    """The cell edges along an axis from its coordinates: the centres, or the edges themselves."""
    import numpy as np

    if centres is None:
        return np.arange(count + 1) - 0.5
    if len(centres) == count + 1:
        return centres
    if len(centres) != count or count < 2:
        raise Unsupported("coordinates that do not fit the heatmap")
    middle = (centres[1:] + centres[:-1]) / 2
    return np.concatenate(
        ([2 * centres[0] - middle[0]], middle, [2 * centres[-1] - middle[-1]])
    )


def _cells(edges, positions):
    """The cell that holds each position, -1 outside."""
    import numpy as np

    if edges[0] > edges[-1]:
        cells = len(edges) - 2 - _cells(edges[::-1], positions)
        return np.where(cells > len(edges) - 2, -1, cells)
    cells = np.searchsorted(edges, positions, side="right") - 1
    return np.where((cells < 0) | (cells > len(edges) - 2), -1, cells)


def _heatmap(trace: dict, layout: dict, xs, ys):
    """A heatmap as an RGBA picture at the pixel positions ``xs``, ``ys``."""
    import numpy as np

    axis = layout.get(trace["coloraxis"], {}) if "coloraxis" in trace else trace
    low, high = ("cmin", "cmax") if "coloraxis" in trace else ("zmin", "zmax")
    z = _array(trace.get("z"))
    if z is None or z.ndim != 2:
        raise Unsupported("a heatmap without a 2-D z")
    if trace.get("transpose"):
        z = z.T
    scale = axis.get("colorscale")
    if not isinstance(scale, list):
        raise Unsupported("a colour scale by name")
    stops = np.array([stop for stop, _ in scale], dtype=float)
    colors = np.array([_color(color) for _, color in scale])
    if axis.get("reversescale"):
        stops, colors = 1 - stops[::-1], colors[::-1]
    finite = z[np.isfinite(z)]
    vmin = axis.get(low, finite.min() if finite.size else 0)
    vmax = axis.get(high, finite.max() if finite.size else 1)
    columns = _cells(_edges(_array(trace.get("x")), z.shape[1]), xs)
    rows = _cells(_edges(_array(trace.get("y")), z.shape[0]), ys)
    values = z[np.ix_(rows, columns)]
    known = np.isfinite(values) & (rows >= 0)[:, None] & (columns >= 0)[None, :]
    levels = np.clip((np.where(known, values, vmin) - vmin) / ((vmax - vmin) or 1), 0, 1)
    # a table of 256 colours, looked up, is much faster than interpolating every pixel
    table = np.stack(
        [np.interp(np.linspace(0, 1, 256), stops, colors[:, c]) for c in range(4)], axis=1
    )
    table[:, 3] *= 255 * float(trace.get("opacity", 1))
    picture = table[(levels * 255).round().astype(int)]
    picture[..., 3] = np.where(known, picture[..., 3], 0)
    return picture.round().astype("uint8")


def _extent(traces: list[dict], axis: str) -> list[float]:
    import numpy as np

    values = []
    for trace in traces:
        data = _array(trace.get(axis))
        if trace.get("type") == "heatmap":
            z = _array(trace.get("z"))
            data = _edges(data, z.shape[1 if axis == "x" else 0])
        if data is not None and np.isfinite(data).any():
            values += [np.nanmin(data), np.nanmax(data)]
    if not values or min(values) == max(values):
        raise Unsupported("an axis without an extent")
    return [float(min(values)), float(max(values))]


def _draw(traces: list[dict], layout: dict, ranges, size: tuple[int, int]):
    """One frame as an RGB picture of ``size``."""
    import numpy as np
    from PIL import Image, ImageDraw

    width, height = (OVERSAMPLE * n for n in size)
    (x0, x1), (y0, y1) = ranges
    background = layout.get("plot_bgcolor") or "white"
    red, green, blue, alpha = _color(background)
    if alpha == 0:
        red, green, blue = 255, 255, 255
    picture = Image.new("RGBA", (width, height), (int(red), int(green), int(blue), 255))
    xs = x0 + (np.arange(width) + 0.5) / width * (x1 - x0)
    ys = y1 - (np.arange(height) + 0.5) / height * (y1 - y0)
    for trace in traces:
        if trace.get("visible", True) is not True:
            continue
        if trace.get("type") == "heatmap":
            layer = Image.fromarray(_heatmap(trace, layout, xs, ys))
        else:
            layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            _lines(ImageDraw.Draw(layer), trace, (x0, x1, y0, y1), (width, height))
        picture.alpha_composite(layer)
    return picture.convert("RGB").resize(size, Image.Resampling.LANCZOS)


def _lines(draw, trace: dict, window, size) -> None:
    import numpy as np

    x, y = _array(trace.get("x")), _array(trace.get("y"))
    if x is None or y is None or not len(x):
        return
    x0, x1, y0, y1 = window
    px = (x - x0) / (x1 - x0) * size[0]
    py = (y1 - y) / (y1 - y0) * size[1]
    mode = trace.get("mode") or "lines"
    opacity = float(trace.get("opacity", 1))

    def ink(style: dict) -> tuple[int, int, int, int]:
        color = style.get("color")
        red, green, blue, alpha = _color(color if isinstance(color, str) else "#0b7a75")
        return int(red), int(green), int(blue), int(255 * alpha * opacity)

    known = np.isfinite(px) & np.isfinite(py)
    if str(trace.get("fill", "")).startswith("tozeroy") and known.any():
        red, green, blue, alpha = ink(
            {"color": trace["fillcolor"]} if "fillcolor" in trace else trace.get("line") or {}
        )
        zero = y1 / (y1 - y0) * size[1]
        points = [(px[i], py[i]) for i in np.flatnonzero(known)]
        draw.polygon(
            [(points[0][0], zero), *points, (points[-1][0], zero)],
            fill=(red, green, blue, alpha if "fillcolor" in trace else alpha // 2),
        )
    if "lines" in mode:
        style = trace.get("line") or {}
        pen = max(1, round(float(style.get("width", 2)) * OVERSAMPLE * 0.75))
        breaks = np.flatnonzero(~known)
        for part in np.split(np.arange(len(px)), breaks):
            points = [(px[i], py[i]) for i in part if known[i]]
            if len(points) > 1:
                draw.line(points, fill=ink(style), width=pen, joint="curve")
    if "markers" in mode:
        style = trace.get("marker") or {}
        diameter = style.get("size", 6)
        radius = OVERSAMPLE * (float(diameter) if isinstance(diameter, (int, float)) else 5) / 3
        for i in np.flatnonzero(known):
            draw.ellipse(
                (px[i] - radius, py[i] - radius, px[i] + radius, py[i] + radius), fill=ink(style)
            )


def _encode(pictures: list, still: int) -> Film:
    import numpy as np

    duration = int(np.clip(LOOP / len(pictures), *FRAME_TIMES))
    for quality in (62, 40, 22):
        buffer = io.BytesIO()
        pictures[0].save(
            buffer, "WEBP", save_all=True, append_images=pictures[1:], duration=duration,
            loop=0, quality=quality, method=4,
        )  # fmt: skip
        if buffer.tell() <= BYTES:
            break
    poster = io.BytesIO()
    pictures[still].save(poster, "WEBP", quality=75, method=4)
    pixels = np.asarray(pictures[still], dtype=float)
    width, height = pictures[0].size
    # the edges that the space around it in a card touches: the sides of a tall film, the top and
    # bottom of a wide one
    sides = (pixels[:, 0], pixels[:, -1]) if width < 1.6 * height else (pixels[0], pixels[-1])
    edge = np.concatenate(sides).mean(axis=0).round().astype(int)
    return Film(
        buffer.getvalue(), poster.getvalue(), width / height, "#%02x%02x%02x" % tuple(edge)
    )


def _thin(count: int) -> list[int]:
    if count <= FRAMES:
        return list(range(count))
    return [round(i * (count - 1) / (FRAMES - 1)) for i in range(FRAMES)]


def draw_plotly(figure: dict) -> Film:
    """The film of a Plotly figure with frames; raises Unsupported for one it does not draw."""
    layout = figure.get("layout") or {}
    frames = figure.get("frames") or []
    base = figure.get("data") or []
    if len(frames) < 2:
        raise Unsupported("no frames")
    if any(re.fullmatch(r"([xy]axis\d+|scene\d*|polar\d*|geo\d*)", key) for key in layout):
        raise Unsupported("several plots, or not a plane one")
    if any(trace.get("type", "scatter") not in ("heatmap", "scatter", "scattergl") for trace in base):
        raise Unsupported("other traces than heatmaps and lines")
    axes = [layout.get("xaxis") or {}, layout.get("yaxis") or {}]
    if any(axis.get("type", "linear") not in ("linear", "-") for axis in axes):
        raise Unsupported("an axis that is not linear")
    ranges = [
        [float(end) for end in axis["range"]] if axis.get("range") else _extent(base, name)
        for name, axis in zip("xy", axes)
    ]
    # an equal aspect is the picture's own; a plot that fills its frame gets the card's
    equal = any("scaleanchor" in axis for axis in axes)
    aspect = abs((ranges[0][1] - ranges[0][0]) / (ranges[1][1] - ranges[1][0])) if equal else 1.6
    if not 0.2 < aspect < 5:
        raise Unsupported("a very long or tall picture")
    size = (SIZE, round(SIZE / aspect)) if aspect >= 1 else (round(SIZE * aspect), SIZE)

    wanted = set(_thin(len(frames)))
    traces = [dict(trace) for trace in base]
    pictures = []
    for index, frame in enumerate(frames):
        # a frame holds only what changes, so also a frame that is left out is applied
        updates = frame.get("data") or []
        places = frame.get("traces") or range(len(updates))
        for place, update in zip(places, updates):
            traces[place] = {**traces[place], **update}
        changes = frame.get("layout") or {}
        for axis, name in enumerate(("xaxis", "yaxis")):
            if (changes.get(name) or {}).get("range"):
                ranges[axis] = [float(end) for end in changes[name]["range"]]
        if index in wanted:
            pictures.append(_draw(traces, layout, ranges, size))
    return _encode(pictures, still=2 * len(pictures) // 3)


def draw_gif(data: bytes) -> Film:
    """The film of a GIF; raises Unsupported for one frame or a broken file."""
    from PIL import Image, ImageSequence

    try:
        gif = Image.open(io.BytesIO(data))
    except OSError as error:
        raise Unsupported("not an image") from error
    count = getattr(gif, "n_frames", 1)
    if count < 2:
        raise Unsupported("no frames")
    wanted = set(_thin(count))
    pictures = []
    for index, frame in enumerate(ImageSequence.Iterator(gif)):
        if index in wanted:
            picture = frame.convert("RGB")
            picture.thumbnail((SIZE, SIZE), Image.Resampling.LANCZOS)
            pictures.append(picture)
    drawn = _encode(pictures, still=2 * len(pictures) // 3)
    drawn.whole = True
    return drawn


def _cached(draw, source: Any, content: bytes, cache: Path | None) -> Film | None:
    """``draw(source)``, kept in ``cache`` by the hash of ``content``; None when it cannot be drawn."""
    key = hashlib.sha256(VERSION.encode() + content).hexdigest()[:20]
    stored = cache / f"{key}.json" if cache else None
    if stored is not None and stored.exists():
        info = json.loads(stored.read_text())
        if info is None:
            return None
        return Film(
            (cache / f"{key}.webp").read_bytes(), (cache / f"{key}-still.webp").read_bytes(), **info
        )
    try:
        film = draw(source)
    except ImportError:  # no Pillow or NumPy in the environment of the docs: not cached
        return None
    except Unsupported:
        film = None
    if stored is not None:
        cache.mkdir(parents=True, exist_ok=True)
        if film:
            (cache / f"{key}.webp").write_bytes(film.webp)
            (cache / f"{key}-still.webp").write_bytes(film.poster)
        info = {"aspect": film.aspect, "ground": film.ground, "whole": film.whole} if film else None
        stored.write_text(json.dumps(info))
    return film


def film_of_plotly(figure: dict, cache: Path | None = None) -> Film | None:
    """The film of a Plotly figure (its JSON as a dict), or None."""
    if len(figure.get("frames") or []) < 2:
        return None
    return _cached(draw_plotly, figure, json.dumps(figure).encode(), cache)


def film_of_gif(data: bytes, cache: Path | None = None) -> Film | None:
    """The film of a GIF, or None."""
    return _cached(draw_gif, data, data, cache)


def still_figure(figure: dict) -> dict:
    """A Plotly film without its frames and controls: what a card draws when there is no film."""
    layout = {
        key: value
        for key, value in (figure.get("layout") or {}).items()
        if key not in ("sliders", "updatemenus")
    }
    return {"data": figure.get("data", []), "layout": layout}
