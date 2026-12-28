"""Wave packets

Two wave packets pass through each other on the surface of deep water.

A packet with the wave vector $\\mathbf{k}$ moves at its group velocity, half as fast as its crests:
$$
\\omega = \\sqrt{g k}, \\qquad v_g = \\frac{\\omega}{2 k}.
$$
Press play, or drag the slider. An animation of heatmaps with a slider plays as a film: smoothly, and with the values
under the cursor when it rests.
"""

import numpy as np
import plotly.graph_objects as go

g = 9.81
x = np.linspace(-20.0, 20.0, 240)
y = np.linspace(-12.0, 12.0, 144)
times = np.linspace(0.0, 16.0, 33)
X, Y = np.meshgrid(x, y)


def packet(t: float, kx: float, ky: float, x0: float, y0: float) -> np.ndarray:
    k = np.hypot(kx, ky)
    omega = np.sqrt(g * k)
    vx, vy = omega / (2 * k**2) * np.array([kx, ky])
    distance = (X - x0 - vx * t) ** 2 + (Y - y0 - vy * t) ** 2
    phase = kx * (X - x0) + ky * (Y - y0) - omega * t
    return np.exp(-distance / 12) * np.cos(phase)


def surface(t: float) -> np.ndarray:
    u = packet(t, 3.0, 0.9, -13.0, -4.0) + packet(t, -3.0, 0.9, 13.0, -4.0)
    return u.astype(np.float32)


def title(t: float) -> str:
    return f"Wave packets at t = {t:.1f} s"


frames = [
    go.Frame(
        data=[go.Heatmap(z=surface(t), coloraxis="coloraxis")],
        name=str(i),
        layout={"title": {"text": title(t)}},
    )
    for i, t in enumerate(times)
]
still = {"mode": "immediate", "frame": {"duration": 0, "redraw": True}}
fig = go.Figure(
    data=[go.Heatmap(x=x, y=y, z=surface(0.0), coloraxis="coloraxis")],
    frames=frames,
    layout={
        "title": {"text": title(0.0)},
        "xaxis": {"title": "x [m]", "constrain": "domain"},
        "yaxis": {"title": "y [m]", "scaleanchor": "x", "constrain": "domain"},
        "coloraxis": {
            "cmin": -1.5,
            "cmax": 1.5,
            "colorscale": [[0, "rgb(5,48,97)"], [0.5, "rgb(247,247,247)"], [1, "rgb(103,0,31)"]],
            "colorbar": {"title": "height"},
        },
        "height": 560,
        "margin": {"b": 150},
        "updatemenus": [
            {
                "type": "buttons",
                "x": 0,
                "y": -0.3,
                "buttons": [
                    {
                        "label": "Play",
                        "method": "animate",
                        "args": [None, {"frame": {"duration": 100, "redraw": True}, "fromcurrent": True}],
                    }
                ],
            }
        ],
        "sliders": [
            {
                "x": 0.15,
                "len": 0.85,
                "y": -0.3,
                "currentvalue": {"prefix": "t = "},
                "steps": [
                    {"label": f"{t:.1f}", "method": "animate", "args": [[str(i)], still]}
                    for i, t in enumerate(times)
                ],
            }
        ],
    },
)
fig.show()
