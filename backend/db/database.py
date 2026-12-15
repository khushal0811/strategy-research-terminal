from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
import os

DEFAULT_LOCAL_URL = "postgresql+asyncpg://postgres:postgres@localhost:5432/strategy_terminal"


def normalize_url(raw: str) -> str:
    """Return a SQLAlchemy asyncpg URL from whatever the provider gives us.

    Handles the connection strings cloud providers hand out:
      - postgres:// and postgresql:// schemes (Supabase, Render, Heroku)
      - libpq query params such as sslmode, which asyncpg does not accept
    """
    for prefix in ("postgres://", "postgresql://"):
        if raw.startswith(prefix):
            raw = "postgresql+asyncpg://" + raw[len(prefix):]
            break

    parts = urlsplit(raw)
    if parts.query:
        drop = {"sslmode", "ssl", "pgbouncer", "connection_limit", "channel_binding"}
        keep = [(k, v) for k, v in parse_qsl(parts.query) if k not in drop]
        raw = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(keep), parts.fragment))
    return raw


raw_url = os.environ.get("DATABASE_URL")
DATABASE_URL = normalize_url(raw_url) if raw_url else DEFAULT_LOCAL_URL

_host = urlsplit(DATABASE_URL).hostname or ""
_is_local = _host in {"localhost", "127.0.0.1", "::1", ""}

# Supabase (and every other hosted Postgres) requires TLS. The statement cache is
# disabled because Supabase's connection pooler (pgbouncer / Supavisor) does not
# support the server-side prepared statements asyncpg uses by default. It is safe
# to leave on for a direct connection too, at a small performance cost.
connect_args: dict = {"statement_cache_size": 0}
if not _is_local:
    connect_args["ssl"] = "require"

print(f"[db] host={_host or 'local'} ssl={'require' if not _is_local else 'off'}")

engine = create_async_engine(
    DATABASE_URL,
    echo=False,
    pool_size=5,
    max_overflow=5,
    pool_recycle=1800,    # recycle connections every 30 min to avoid stale connections
    pool_pre_ping=True,   # validate connections before use (handles PG idle timeouts)
    connect_args=connect_args,
)

AsyncSessionLocal = sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)

Base = declarative_base()


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session


async def create_tables():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # Self-healing migration: Automatically add the 'trades' column if it's missing in older DB tables
    from sqlalchemy import text
    try:
        async with engine.begin() as conn:
            await conn.execute(text("ALTER TABLE backtest_runs ADD COLUMN IF NOT EXISTS trades JSON;"))
    except Exception as e:
        # Log gracefully if the DB doesn't support IF NOT EXISTS or other issues
        print(f"Auto-migration warning: {e}")
