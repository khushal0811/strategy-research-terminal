"""Supabase Auth verification.

The frontend signs users in with Supabase (Google or GitHub) and sends the Supabase
access token as a Bearer token. This module verifies that token and maps it to a
local user row, which holds the per-user transaction cost settings.

Tokens are verified against the project's public keys (JWKS), so Supabase can rotate
its signing keys without a redeploy. Set SUPABASE_URL. Projects still using the
legacy symmetric key can set SUPABASE_JWT_SECRET instead and the token is verified
with HS256.
"""

import os
import uuid
from typing import Any, Optional

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.database import get_db
from db.models import User

SUPABASE_URL = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
SUPABASE_JWT_SECRET = os.environ.get("SUPABASE_JWT_SECRET")

# Supabase access tokens carry aud="authenticated". python-jose rejects a token that
# has an aud claim unless we say which audience we expect, so this must be passed.
SUPABASE_AUDIENCE = os.environ.get("SUPABASE_JWT_AUDIENCE", "authenticated")

bearer_scheme = HTTPBearer(auto_error=False)

_jwks_cache: Optional[dict] = None


def _unauthorized(detail: str = "Invalid or expired token") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


async def _get_jwks() -> Optional[dict]:
    """Fetch the project's public keys, cached for the life of the process."""
    global _jwks_cache
    if _jwks_cache is not None:
        return _jwks_cache
    if not SUPABASE_URL:
        return None
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.get(f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json")
            res.raise_for_status()
            _jwks_cache = res.json()
            return _jwks_cache
    except Exception as exc:  # network problem, bad URL, and so on
        print(f"[auth] could not fetch JWKS from {SUPABASE_URL}: {exc}")
        return None


def _log_rejection(token: str, exc: Optional[Exception]) -> None:
    """Say why a token was rejected. The token itself is never logged."""
    try:
        header = jwt.get_unverified_header(token)
        claims = jwt.get_unverified_claims(token)
        detail = {k: claims.get(k) for k in ("iss", "aud", "role", "sub")}
        print(
            "[auth] token rejected: "
            f"{exc}; alg={header.get('alg')} kid={header.get('kid')} claims={detail}"
        )
    except Exception:
        # Not a JWT at all, so something other than a Supabase access token arrived.
        print(f"[auth] token rejected: {exc}; not a parseable JWT (length {len(token)})")


async def decode_supabase_token(token: str) -> dict[str, Any]:
    """Return the claims of a Supabase access token, or raise 401."""
    reason: Optional[Exception] = None

    jwks = await _get_jwks()
    if jwks:
        try:
            return jwt.decode(
                token,
                jwks,
                algorithms=["ES256", "RS256", "EdDSA", "HS256"],
                audience=SUPABASE_AUDIENCE,
            )
        except JWTError as exc:
            reason = exc  # fall through to the shared secret, if one is configured
    else:
        print("[auth] no JWKS available, check SUPABASE_URL")

    if SUPABASE_JWT_SECRET:
        try:
            return jwt.decode(
                token,
                SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                audience=SUPABASE_AUDIENCE,
            )
        except JWTError as exc:
            reason = exc

    _log_rejection(token, reason)
    raise _unauthorized()


def _profile_from_claims(claims: dict[str, Any]) -> dict[str, Any]:
    """Pull the display fields out of a Supabase token."""
    meta = claims.get("user_metadata") or {}
    return {
        "email": claims.get("email"),
        "name": meta.get("full_name") or meta.get("name") or meta.get("user_name"),
        "avatar_url": meta.get("avatar_url") or meta.get("picture"),
        "provider": (claims.get("app_metadata") or {}).get("provider"),
    }


async def _get_or_create_user(claims: dict[str, Any], db: AsyncSession) -> User:
    """First sign-in creates the local row; later sign-ins reuse it."""
    try:
        user_id = uuid.UUID(str(claims.get("sub")))
    except (TypeError, ValueError):
        raise _unauthorized("Token has no usable subject")

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()

    if user is None:
        user = User(id=user_id, is_active=True, **_profile_from_claims(claims))
        db.add(user)
        await db.commit()
        await db.refresh(user)
    elif not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled")

    return user


async def get_current_user(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    if creds is None or not creds.credentials:
        print("[auth] request arrived without a bearer token")
        raise _unauthorized("Not authenticated")
    claims = await decode_supabase_token(creds.credentials)
    return await _get_or_create_user(claims, db)


async def get_current_user_from_token(token: str, db: AsyncSession) -> User:
    """Resolve a user from a raw token string. Used by the WebSocket endpoint,
    which receives the token as a query parameter."""
    claims = await decode_supabase_token(token)
    return await _get_or_create_user(claims, db)
