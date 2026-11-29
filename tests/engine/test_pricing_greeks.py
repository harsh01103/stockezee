"""Unit tests for the engine's Black-Scholes pricing, Greeks and implied-volatility solver."""
import math

import pytest

from ._load import load_functions

fn = load_functions()

# Textbook reference: S=K=100, T=1y, r=5%, sigma=20%
S, K, T, R, SIG = 100.0, 100.0, 1.0, 0.05, 0.20


class TestNormalDistribution:
    def test_cdf_known_points(self):
        assert fn.norm_cdf(0.0) == pytest.approx(0.5)
        assert fn.norm_cdf(1.96) == pytest.approx(0.975, abs=1e-4)
        assert fn.norm_cdf(-1.0) == pytest.approx(0.158655, abs=1e-6)

    def test_cdf_symmetry(self):
        for x in (0.3, 1.1, 2.5):
            assert fn.norm_cdf(x) + fn.norm_cdf(-x) == pytest.approx(1.0)

    def test_pdf_peak_and_symmetry(self):
        assert fn.norm_pdf(0.0) == pytest.approx(1 / math.sqrt(2 * math.pi))
        assert fn.norm_pdf(1.3) == pytest.approx(fn.norm_pdf(-1.3))


class TestPrice:
    def test_reference_call_and_put(self):
        call = fn._bs_price_math(S, K, T, SIG, R, True)
        put = fn._bs_price_math(S, K, T, SIG, R, False)
        assert call == pytest.approx(10.4506, abs=1e-3)
        assert put == pytest.approx(5.5735, abs=1e-3)

    @pytest.mark.parametrize("strike", [80.0, 100.0, 125.0])
    def test_put_call_parity(self, strike):
        c = fn._bs_price_math(S, strike, 0.5, 0.3, R, True)
        p = fn._bs_price_math(S, strike, 0.5, 0.3, R, False)
        assert c - p == pytest.approx(S - strike * math.exp(-R * 0.5), abs=1e-9)

    def test_price_increases_with_volatility(self):
        assert fn._bs_price_math(S, K, T, 0.35, R, True) > fn._bs_price_math(S, K, T, 0.15, R, True)

    def test_vega_helper_agrees_with_price_function(self):
        price, vega = fn.bs_price_and_vega(S, K, T, R, SIG, True)
        assert price == pytest.approx(fn._bs_price_math(S, K, T, SIG, R, True), abs=1e-9)
        assert vega == pytest.approx(37.524, abs=1e-2)  # per 1.00 of vol (not per 1 point)

    def test_expired_option_is_intrinsic_value(self):
        assert fn.bs_price_and_vega(110.0, 100.0, 0.0, R, SIG, True) == (10.0, 0.0)
        assert fn.bs_price_and_vega(90.0, 100.0, 0.0, R, SIG, True) == (0.0, 0.0)
        assert fn.bs_price_and_vega(90.0, 100.0, 0.0, R, SIG, False) == (10.0, 0.0)


class TestDelta:
    def test_reference_values(self):
        assert fn._bs_delta_math(S, K, T, SIG, R, True) == pytest.approx(0.6368, abs=1e-3)
        assert fn._bs_delta_math(S, K, T, SIG, R, False) == pytest.approx(-0.3632, abs=1e-3)

    def test_call_minus_put_delta_is_one(self):
        c = fn._bs_delta_math(24000, 24100, 7 / 365, 0.14, 0.07, True)
        p = fn._bs_delta_math(24000, 24100, 7 / 365, 0.14, 0.07, False)
        assert c - p == pytest.approx(1.0)

    def test_matches_finite_difference(self):
        h = 0.01
        up = fn._bs_price_math(S + h, K, T, SIG, R, True)
        dn = fn._bs_price_math(S - h, K, T, SIG, R, True)
        assert (up - dn) / (2 * h) == pytest.approx(fn._bs_delta_math(S, K, T, SIG, R, True), abs=1e-4)

    def test_deep_itm_and_otm_limits(self):
        assert fn._bs_delta_math(24000, 20000, 0.05, 0.15, 0.07, True) == pytest.approx(1.0, abs=1e-6)
        assert fn._bs_delta_math(24000, 28000, 0.05, 0.15, 0.07, True) == pytest.approx(0.0, abs=1e-4)


class TestGreeks:
    @pytest.fixture
    def call(self):
        g, v, th, vanna, vomma, charm, speed = fn._bs_greeks_math(S, K, T, SIG, R, True)
        return dict(gamma=g, vega=v, theta=th, vanna=vanna, vomma=vomma, charm=charm, speed=speed)

    @pytest.fixture
    def put(self):
        g, v, th, *_ = fn._bs_greeks_math(S, K, T, SIG, R, False)
        return dict(gamma=g, vega=v, theta=th)

    def test_gamma_and_vega_reference(self, call):
        assert call["gamma"] == pytest.approx(0.018762, abs=1e-5)
        assert call["vega"] == pytest.approx(0.37524, abs=1e-4)  # engine quotes vega per 1 vol point

    def test_theta_is_per_day_and_negative_for_a_long_atm_call(self, call):
        assert call["theta"] == pytest.approx(-0.01757, abs=1e-4)
        assert call["theta"] < 0

    def test_gamma_and_vega_same_for_calls_and_puts(self, call, put):
        assert put["gamma"] == pytest.approx(call["gamma"])
        assert put["vega"] == pytest.approx(call["vega"])

    def test_gamma_matches_finite_difference_of_delta(self):
        h = 0.01
        up = fn._bs_delta_math(S + h, K, T, SIG, R, True)
        dn = fn._bs_delta_math(S - h, K, T, SIG, R, True)
        gamma = fn._bs_greeks_math(S, K, T, SIG, R, True)[0]
        assert (up - dn) / (2 * h) == pytest.approx(gamma, abs=1e-5)

    def test_vega_matches_finite_difference_of_price(self):
        h = 1e-4
        up = fn._bs_price_math(S, K, T, SIG + h, R, True)
        dn = fn._bs_price_math(S, K, T, SIG - h, R, True)
        vega = fn._bs_greeks_math(S, K, T, SIG, R, True)[1]
        assert (up - dn) / (2 * h) / 100 == pytest.approx(vega, abs=1e-4)

    def test_theta_matches_finite_difference_of_price(self):
        dt = 1 / 365
        now = fn._bs_price_math(S, K, T, SIG, R, True)
        later = fn._bs_price_math(S, K, T - dt, SIG, R, True)
        theta = fn._bs_greeks_math(S, K, T, SIG, R, True)[2]
        assert later - now == pytest.approx(theta, abs=2e-4)

    def test_atm_gamma_peaks_near_expiry(self):
        far = fn._bs_greeks_math(24000, 24000, 30 / 365, 0.14, 0.07, True)[0]
        near = fn._bs_greeks_math(24000, 24000, 1 / 365, 0.14, 0.07, True)[0]
        assert near > far


class TestImpliedVol:
    @pytest.mark.parametrize("sigma", [0.08, 0.15, 0.30, 0.60])
    @pytest.mark.parametrize("is_call", [True, False])
    def test_round_trip(self, sigma, is_call):
        t = 14 / 365
        price = fn._bs_price_math(24000, 24200, t, sigma, 0.07, is_call)
        assert fn.calculate_live_iv(24000, 24200, t, 0.07, price, is_call) == pytest.approx(sigma, abs=2e-3)

    def test_price_below_intrinsic_returns_floor(self):
        assert fn.calculate_live_iv(24000, 23000, 7 / 365, 0.07, 500.0, True) == 0.001

    def test_result_is_bounded(self):
        iv = fn.calculate_live_iv(24000, 24000, 1 / 365, 0.07, 5000.0, True)
        assert 0.001 <= iv <= 3.0
