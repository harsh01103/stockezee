"""The recorder's startup check must accept a fresh login made through the web server."""
import json
import os
import time

import pytest
from cryptography.fernet import Fernet

import auth.token_store
from auth.auth_manager import AuthManager
from auth.schema import TokenMeta, TokenState
from auth.token_store import TokenStore


@pytest.fixture
def manager(tmp_path, monkeypatch):
    monkeypatch.setenv("TOKEN_ENCRYPTION_KEY", Fernet.generate_key().decode())
    monkeypatch.setattr(auth.token_store, "CONFIG_DIR", tmp_path)
    monkeypatch.setattr(auth.token_store, "TOKEN_ENC_PATH", tmp_path / "token.enc")
    monkeypatch.setattr(auth.token_store, "TOKEN_META_PATH", tmp_path / "token_meta.json")
    monkeypatch.setattr(auth.token_store, "WEB_TOKEN_PATH", tmp_path / "upstox_token.json")
    return AuthManager()


def _save_old_login(state, expires_at):
    now = time.time()
    TokenStore().save_token(
        {"access_token": "old"},
        TokenMeta(state=state, created_at=now - 200000, expires_at=expires_at),
    )
    old = now - 100
    os.utime(auth.token_store.TOKEN_ENC_PATH, (old, old))


def _web_login(token="fresh"):
    auth.token_store.WEB_TOKEN_PATH.write_text(json.dumps({"access_token": token}), encoding="utf-8")


@pytest.mark.parametrize(
    "state,expires_offset",
    [(TokenState.EXPIRED, 86400), (TokenState.VALID, -86400)],
    ids=["marked_expired", "past_24h"],
)
def test_fresh_web_login_passes_startup_check(manager, state, expires_offset):
    _save_old_login(state, time.time() + expires_offset)
    _web_login()

    assert manager.is_token_valid() is True
    assert manager.get_access_token() == "fresh"


def test_expired_status_still_rejected_without_new_login(manager):
    _save_old_login(TokenState.EXPIRED, time.time() + 86400)
    _web_login()
    # The web login is older than the saved token, so there is nothing new to pick up.
    old = time.time() - 500
    os.utime(auth.token_store.WEB_TOKEN_PATH, (old, old))

    assert manager.is_token_valid() is False
