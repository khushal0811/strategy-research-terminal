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


def run_migrations() -> None:
    """
    Bring the database to the latest schema with Alembic (blocking).

    The schema changes through versioned files in backend/alembic/versions, never by
    create_all(). Revision 0001 is idempotent, so a database that predates Alembic is
    upgraded in place. To change the schema:

        cd backend
        alembic revision --autogenerate -m "describe the change"
        # review the generated file, then it applies on the next startup
    """
    from pathlib import Path
    from alembic import command
    from alembic.config import Config

    here = Path(__file__).resolve().parent.parent
    cfg = Config(str(here / "alembic.ini"))
    cfg.set_main_option("script_location", str(here / "alembic"))
    command.upgrade(cfg, "head")


async def create_tables():
    """Apply pending migrations. Kept under its old name so callers do not change."""
    import asyncio

    # Alembic's env.py runs its own event loop, so run it off the server's loop.
    await asyncio.to_thread(run_migrations)
