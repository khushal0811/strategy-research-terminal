"""
Offline test setup. Nothing here touches the network, Supabase, or a real database.

The environment is configured BEFORE the app is imported, because config.py reads it at
import time. Market data is synthetic Parquet written to a temp directory.
"""
import os
import sys
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

HERE = Path(__file__).resolve().parent
PLATFORM = HERE.parents[2]                       # strategy-research/
ENGINE = PLATFORM / "Event-Driven-Backtesting-Engine"
PIPELINE = PLATFORM / "Backtester-Oriented-Market-Data-Pipeline"

DATA_DIR = tempfile.mkdtemp(prefix="terminal-test-data-")
JWT_SECRET = "test-secret-test-secret-test-secret-123456"

os.environ["DATA_DIR"] = DATA_DIR
os.environ["ENGINE_PATH"] = str(ENGINE)
os.environ["PIPELINE_PATH"] = str(PIPELINE)
os.environ["SUPABASE_JWT_SECRET"] = JWT_SECRET
os.environ["SUPABASE_URL"] = ""                  # no JWKS fetch: HS256 secret only
os.environ.pop("ALLOW_CUSTOM_STRATEGIES", None)
for p in (str(ENGINE), str(PIPELINE)):
    if p not in sys.path:
        sys.path.insert(0, p)

SYMBOLS = ["AAPL", "SPY"]
BARS = pd.bdate_range("2022-01-03", "2023-12-29", tz="UTC")


def _write_market_data() -> None:
    from market_data.storage import save_to_parquet
    rng = np.random.default_rng(11)
    t = np.arange(len(BARS))
    for s in SYMBOLS:
        close = 100 * np.exp(0.0003 * t + 0.25 * np.sin(t / 40) + np.cumsum(rng.normal(0, 0.01, len(BARS))))
        save_to_parquet(pd.DataFrame({
            "timestamp": BARS, "symbol": s, "open": close * 0.99, "high": close * 1.02,
            "low": close * 0.98, "close": close, "volume": 5_000_000.0}), s, DATA_DIR)


_write_market_data()


@pytest.fixture(scope="session")
def data_dir():
    return DATA_DIR


@pytest.fixture
def payload():
    return {
        "symbols": ["AAPL"],
        "strategy": {"type": "moving_average_crossover", "parameters": {"short_window": 5, "long_window": 20}},
        "start_date": "2022-01-03", "end_date": "2023-12-29",
        "initial_capital": 100000, "position_sizing": "percentage", "position_size": 20.0,
        "risk_per_trade": 0.02, "benchmark_symbol": "SPY", "include_dividends": False,
    }
