"""Time steps for a particle in a force field: kick, drift and their leapfrog."""

from __future__ import annotations

from collections.abc import Callable

import numpy as np
from methodcard import ConservationProblem, ConvergenceProblem, NumericalMethod, StabilityProblem


class Scheme(NumericalMethod, abstract=True):
    """A one-step scheme for ``x'' = a(x)``."""

    def step(self, x, v, dt: float, acceleration: Callable) -> tuple:
        """Advance ``(x, v)`` by ``dt``."""
        raise NotImplementedError


class Kick(Scheme):
    """Change the velocity by the acceleration at the current position."""

    equations = {"update": r"v^{n+1} = v^n + a(x^n)\,\Delta t"}

    def step(self, x, v, dt: float, acceleration: Callable) -> tuple:
        """Advance the velocity only."""
        return x, v + dt * acceleration(x)


class Drift(Scheme):
    """Move the position at the current velocity."""

    equations = {"update": r"x^{n+1} = x^n + v^n\,\Delta t"}
    assumptions = ("velocity constant over the step",)

    def step(self, x, v, dt: float, acceleration: Callable) -> tuple:
        """Advance the position only."""
        return x + dt * v, v


def _oscillate(dt: float, steps: int) -> tuple[float, float]:
    """The leapfrog on ``x'' = -x``, from ``x = 1`` at rest."""
    x, v = 1.0, 0.0
    for _ in range(steps):
        x, v = Leapfrog().step(x, v, dt, lambda x: -x)
    return x, v


def _energy_problem() -> ConservationProblem:
    """The energy of the oscillator after ``t = 1``."""

    def drift(dt: float) -> float:
        x, v = _oscillate(dt, round(1.0 / dt))
        return x**2 + v**2 - 1.0

    return ConservationProblem(drift, steps=(0.1, 0.05, 0.025))


def _stability_problem() -> StabilityProblem:
    """The amplitude after 200 steps."""
    return StabilityProblem(lambda dt: abs(_oscillate(dt, 200)[0]))


class Leapfrog(Scheme):
    """Half a kick, a drift and half a kick: the velocity Verlet scheme."""

    equations = {
        "half_kick": r"v^{n+1/2} = v^n + \tfrac{1}{2} a(x^n)\,\Delta t",
        "drift": r"x^{n+1} = x^n + v^{n+1/2}\,\Delta t",
        "kick": r"v^{n+1} = v^{n+1/2} + \tfrac{1}{2} a(x^{n+1})\,\Delta t",
        "energy": r"\left|H(x^n, v^n) - H(x^0, v^0)\right| = \mathcal{O}(\Delta t^2) \quad \text{for all } n",
    }
    order = {"x": 2, "v": 2}
    assumptions = ("the acceleration depends on the position only",)
    references = ("Hairer, Lubich and Wanner, Geometric Numerical Integration (2006), section I.1.4",)
    components = (Kick, Drift)
    conserves = {"energy": 2}
    limits = {"frequency": 2.0}
    proofs = {"PU-04": r"stable for $\omega\,\Delta t < 2$"}
    checks = {"energy": _energy_problem, "frequency": _stability_problem}

    @classmethod
    def convergence_problem(cls) -> ConvergenceProblem:
        """The oscillator at ``t = 1``."""

        def error(dt: float) -> dict[str, float]:
            x, v = _oscillate(dt, round(1.0 / dt))
            return {"x": abs(x - np.cos(1.0)), "v": abs(v + np.sin(1.0))}

        return ConvergenceProblem(error, steps=(0.1, 0.05, 0.025))

    def step(self, x, v, dt: float, acceleration: Callable) -> tuple:
        """Advance ``(x, v)`` by one leapfrog step."""
        v = v + 0.5 * dt * acceleration(x)
        x = x + dt * v
        return x, v + 0.5 * dt * acceleration(x)

    def run(self, x, v, dt: float, steps: int, acceleration: Callable) -> np.ndarray:
        """Take ``steps`` steps and return the positions, ``(steps + 1,)``."""
        positions = [x]
        for _ in range(steps):
            x, v = self.step(x, v, dt, acceleration)
            positions.append(x)
        return np.asarray(positions)
