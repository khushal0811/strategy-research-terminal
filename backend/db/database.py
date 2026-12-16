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

    # Self-healing migrations: bring an older table up to the current shape without
    # a migration tool. Each statement is best-effort, so a fresh database (where
    # create_all already built the current schema) simply reports and moves on.
    from sqlalchemy import text

    statements = [
        # Added when the trades log moved out of the metrics JSON blob
        "ALTER TABLE backtest_runs ADD COLUMN IF NOT EXISTS trades JSON;",
        # Supabase Auth owns identity now; these hold the display fields
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS name VARCHAR(255);",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(512);",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS provider VARCHAR(32);",
        # Columns from the old password-based auth. Relax them so sign-in still works
        # on a database created before this change.
        "ALTER TABLE users ALTER COLUMN password DROP NOT NULL;",
        "ALTER TABLE users ALTER COLUMN username DROP NOT NULL;",
        "ALTER TABLE users ALTER COLUMN email DROP NOT NULL;",
    ]

    for statement in statements:
        try:
            async with engine.begin() as conn:
                await conn.execute(text(statement))
        except Exception as e:
            print(f"Auto-migration skipped ({statement.split()[2]}): {e}")
