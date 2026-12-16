"""Token verification and user mapping. No network: tokens are signed with a test secret."""
import asyncio
import time
import uuid

import pytest
from fastapi import HTTPException
from jose import jwt

from auth import utils
from conftest import JWT_SECRET


def _token(secret=JWT_SECRET, **over):
    claims = {"sub": str(uuid.uuid4()), "aud": "authenticated", "exp": int(time.time()) + 600,
              "email": "a@example.com", "user_metadata": {"full_name": "Ada"}, "app_metadata": {"provider": "google"}}
    claims.update(over)
    return jwt.encode(claims, secret, algorithm="HS256")


def run(coro):
    return asyncio.run(coro)


def test_valid_token_is_accepted():
    claims = run(utils.decode_supabase_token(_token()))
    assert claims["email"] == "a@example.com"


@pytest.mark.parametrize("bad", [
    lambda: _token(secret="some-other-secret-some-other-secret-1234"),   # wrong signature
    lambda: _token(exp=int(time.time()) - 10),                            # expired
    lambda: _token(aud="anon"),                                           # wrong audience
    lambda: "not.a.jwt",
])
def test_bad_tokens_are_rejected_with_401(bad):
    with pytest.raises(HTTPException) as e:
        run(utils.decode_supabase_token(bad()))
    assert e.value.status_code == 401


def test_token_signed_with_none_algorithm_is_rejected():
    import base64, json
    b = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()
    forged = f"{b({'alg': 'none', 'typ': 'JWT'})}.{b({'sub': str(uuid.uuid4()), 'aud': 'authenticated', 'exp': int(time.time()) + 600})}."
    with pytest.raises(HTTPException) as e:
        run(utils.decode_supabase_token(forged))
    assert e.value.status_code == 401


def test_profile_prefers_full_name_then_falls_back():
    p = utils._profile_from_claims({"email": "x@y.z", "user_metadata": {"user_name": "gh-user", "picture": "u"},
                                    "app_metadata": {"provider": "github"}})
    assert p == {"email": "x@y.z", "name": "gh-user", "avatar_url": "u", "provider": "github"}
    assert utils._profile_from_claims({})["name"] is None


class _Result:
    def __init__(self, user): self._u = user
    def scalar_one_or_none(self): return self._u


class _FakeDb:
    def __init__(self, user=None): self.user, self.added, self.commits = user, [], 0
    async def execute(self, _q): return _Result(self.user)
    def add(self, o): self.added.append(o)
    async def commit(self): self.commits += 1
    async def refresh(self, _o): pass


def test_first_sign_in_creates_the_local_user():
    db, sub = _FakeDb(), str(uuid.uuid4())
    user = run(utils._get_or_create_user({"sub": sub, "email": "n@e.w"}, db))
    assert str(user.id) == sub and db.added == [user] and db.commits == 1


def test_returning_user_is_reused_not_duplicated():
    existing = type("U", (), {"is_active": True})()
    db = _FakeDb(existing)
    assert run(utils._get_or_create_user({"sub": str(uuid.uuid4())}, db)) is existing
    assert db.added == []


def test_disabled_account_gets_403():
    db = _FakeDb(type("U", (), {"is_active": False})())
    with pytest.raises(HTTPException) as e:
        run(utils._get_or_create_user({"sub": str(uuid.uuid4())}, db))
    assert e.value.status_code == 403


def test_token_without_a_usable_subject_is_401():
    with pytest.raises(HTTPException) as e:
        run(utils._get_or_create_user({"sub": "not-a-uuid"}, _FakeDb()))
    assert e.value.status_code == 401


def test_missing_bearer_token_is_401():
    with pytest.raises(HTTPException) as e:
        run(utils.get_current_user(creds=None, db=_FakeDb()))
    assert e.value.status_code == 401
