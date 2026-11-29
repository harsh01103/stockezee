"""Load pure functions out of the trading engine *without importing the whole module*.

`OPTIONS/runner.py` is a long-running service: importing it pulls in numba, polars, the broker
client and sets up logging/threads. The pricing maths inside it is pure, so we extract just those
function definitions from the real source file (not a copy) and execute them in an isolated namespace.
The `@njit` decorators are stripped, which keeps the numerics identical but runs on plain Python.
"""
from __future__ import annotations

import ast
import math
from pathlib import Path
from types import SimpleNamespace

RUNNER = Path(__file__).resolve().parents[2] / "OPTIONS" / "runner.py"

PRICING_FUNCTIONS = [
    "norm_cdf",
    "norm_pdf",
    "bs_price_and_vega",
    "calculate_live_iv",
    "_bs_delta_math",
    "_bs_price_math",
    "_bs_greeks_math",
]


def load_functions(path: Path = RUNNER, names: list[str] = PRICING_FUNCTIONS) -> SimpleNamespace:
    tree = ast.parse(path.read_text(encoding="utf-8"))
    wanted = {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in names}
    missing = set(names) - set(wanted)
    if missing:
        raise LookupError(f"functions not found in {path.name}: {sorted(missing)}")
    for node in wanted.values():
        node.decorator_list = []
    module = ast.Module(body=[wanted[n] for n in names], type_ignores=[])
    ns: dict = {"math": math}
    exec(compile(ast.fix_missing_locations(module), str(path), "exec"), ns)  # noqa: S102 - trusted repo source
    return SimpleNamespace(**{n: ns[n] for n in names})
