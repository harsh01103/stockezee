"""The decoder keeps the whole order book and trade detail from the full feed."""
import polars as pl

from market.decoder import ProtobufDecoder
from market.proto import MarketDataFeedV3_pb2 as pb
from market.schema import BOOK_FIELDS

KEY = "NSE_FO|NIFTY26071424000CE"


def _payload(levels):
    resp = pb.FeedResponse()
    mff = resp.feeds[KEY].fullFeed.marketFF
    mff.ltpc.ltp, mff.ltpc.ltt, mff.ltpc.ltq = 150.5, 1784000000000, 130
    mff.atp, mff.vtt, mff.oi, mff.iv, mff.tbq, mff.tsq = 148.2, 9000, 12000, 0.14, 50000, 42000
    mff.optionGreeks.delta, mff.optionGreeks.gamma, mff.optionGreeks.theta, mff.optionGreeks.vega = 0.52, 0.001, -9.5, 11.0
    for i in range(levels):
        mff.marketLevel.bidAskQuote.add(bidQ=100 + i, bidP=150.0 - i * 0.05, askQ=200 + i, askP=150.5 + i * 0.05)
    return resp.SerializeToString()


def test_all_five_levels_and_trade_fields_are_kept():
    tick = ProtobufDecoder().decode(_payload(5))[0]
    assert (tick.bid, tick.ask) == (150.0, 150.5)
    assert (tick.bid_p1, tick.bid_q1, tick.ask_p1, tick.ask_q1) == (150.0, 100, 150.5, 200)
    assert (round(tick.bid_p5, 2), tick.bid_q5, round(tick.ask_p5, 2), tick.ask_q5) == (149.8, 104, 150.7, 204)
    assert tick.depth_levels == 5
    assert (tick.ltq, tick.tbq, tick.tsq) == (130, 50000, 42000)
    assert round(tick.atp, 2) == 148.2 and round(tick.iv, 2) == 0.14 and round(tick.delta, 2) == 0.52


def test_levels_that_disappear_are_cleared_not_left_stale():
    decoder = ProtobufDecoder()
    decoder.decode(_payload(5))
    tick = decoder.decode(_payload(2))[0]
    assert tick.depth_levels == 2 and tick.bid_q2 == 101
    assert (tick.bid_p3, tick.bid_q3, tick.ask_p5, tick.ask_q5) == (0.0, 0.0, 0.0, 0.0)


def test_ticks_write_to_parquet_with_the_book_columns(tmp_path):
    ticks = ProtobufDecoder().decode(_payload(5))
    path = tmp_path / "t.parquet"
    pl.DataFrame([t.model_dump() for t in ticks]).write_parquet(path)
    df = pl.read_parquet(path)
    assert all(c in df.columns for c in BOOK_FIELDS)
    assert "bid_q3" not in ticks[0].model_dump_json(exclude=set(BOOK_FIELDS))  # the engine's stream is unchanged
