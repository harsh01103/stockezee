"""Unit tests for forward-return labelling (OPTIONS/research/labels.py)."""
import sys
from pathlib import Path

import pytest

pl = pytest.importorskip("polars")
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "OPTIONS"))
from research.labels import compute_labels  # noqa: E402


def make_frame(n=8, step_ms=60_000, start_ltp=100.0, start_spot=24000.0):
    """One contract, `n` minutes of data: spot +10/min, ltp +1/min."""
    return pl.DataFrame(
        {
            "underlying": ["NIFTY"] * n,
            "expiry": ["2026-06-30"] * n,
            "strike": [24000.0] * n,
            "option_type": ["CE"] * n,
            "timestamp": [1_000_000 + i * step_ms for i in range(n)],
            "spot": [start_spot + 10 * i for i in range(n)],
            "ltp": [start_ltp + i for i in range(n)],
        }
    )


def test_empty_frame_is_returned_unchanged():
    empty = make_frame(0)
    assert compute_labels(empty, 1).is_empty()


def test_adds_all_label_columns():
    out = compute_labels(make_frame(), 15)
    for h in ("15m", "30m", "60m"):
        assert f"future_move_pct_{h}" in out.columns
        assert f"future_option_move_{h}" in out.columns


def test_forward_return_uses_the_correct_shift():
    # 1-minute bars: +15m label looks 15 rows ahead; with a 15-minute interval it is 1 row ahead.
    out = compute_labels(make_frame(n=4), 15)
    first = out.row(0, named=True)
    assert first["future_move_pct_15m"] == pytest.approx(24010 / 24000 - 1)
    assert first["future_option_move_15m"] == pytest.approx(101 / 100 - 1)


def test_last_rows_have_no_future_and_are_null():
    out = compute_labels(make_frame(n=4), 15)
    assert out["future_move_pct_15m"][-1] is None
    assert out["future_option_move_15m"][-1] is None


def test_labels_never_leak_across_contracts():
    a = make_frame(n=3)
    b = make_frame(n=3).with_columns(pl.lit("PE").alias("option_type"), (pl.col("spot") * 0 + 5000).alias("spot"))
    out = compute_labels(pl.concat([a, b]), 15)
    ce_last = out.filter(pl.col("option_type") == "CE").sort("timestamp").row(-1, named=True)
    # The last CE row must not borrow the first PE row's values.
    assert ce_last["future_move_pct_15m"] is None


def test_output_is_sorted_by_contract_then_time():
    shuffled = make_frame(n=5).sample(fraction=1.0, shuffle=True, seed=3)
    out = compute_labels(shuffled, 15)
    assert out["timestamp"].to_list() == sorted(out["timestamp"].to_list())


@pytest.mark.parametrize("interval,expected_shift", [(1, 15), (5, 3), (15, 1), (60, 1)])
def test_shift_scales_with_interval(interval, expected_shift):
    n = expected_shift + 2
    out = compute_labels(make_frame(n=n), interval)
    assert out["future_move_pct_15m"][0] == pytest.approx((24000 + 10 * expected_shift) / 24000 - 1)
