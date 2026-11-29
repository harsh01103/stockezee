from unittest.mock import MagicMock

import pytest
from market.nse_client import NSEClient


@pytest.fixture
def market_client(monkeypatch):
    client = NSEClient(ttl_sec=20)
    session = MagicMock()
    monkeypatch.setattr(client, "_get_session", lambda: session)
    monkeypatch.setattr(client, "_refresh_cookies", lambda **kwargs: True)
    return client, session


@pytest.mark.asyncio
async def test_option_chain_requests_the_selected_contract(market_client):
    client, session = market_client
    info, chain = MagicMock(status_code=200), MagicMock(status_code=200)
    info.json.return_value = {"expiryDates": ["01-12-2026"]}
    chain.json.return_value = {"records": {"data": [{"strikePrice": 25000}]}}
    session.get.side_effect = [info, chain]
    assert await client.get_option_chain("NIFTY") == chain.json.return_value
    assert session.get.call_args.args[0].endswith("type=Indices&symbol=NIFTY&expiry=01-12-2026")


@pytest.mark.asyncio
async def test_empty_chain_has_no_quotes(market_client):
    client, session = market_client
    session.get.return_value.json.return_value = {"records": {"data": []}}
    assert await client.get_option_chain("NIFTY", "01-12-2026") is None


@pytest.mark.asyncio
async def test_outage_uses_only_cached_matching_contract(market_client):
    client, session = market_client
    cached = {"records": {"data": [{"strikePrice": 25000}]}}
    client.cache["option_chain_v3_type=Indices&symbol=NIFTY&expiry=01-12-2026"] = cached
    session.get.return_value.status_code = 404
    assert await client.get_option_chain("NIFTY", "01-12-2026") == cached
    assert await client.get_option_chain("NIFTY", "08-12-2026") is None
