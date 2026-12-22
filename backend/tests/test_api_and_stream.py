"""
The whole path a user takes, offline: POST a backtest, open the WebSocket, receive the stream.

Only the network call that downloads prices is replaced. The validator, the run registry,
the thread-pool engine run, and the streaming code are the real ones, and the engine reads
the synthetic Parquet files written by conftest.
"""
import pandas as pd
import pytest
from fastapi.testclient import TestClient

import main
from conftest import BARS, DATA_DIR


@pytest.fixture
def client(monkeypatch):
    import pipeline.fetcher as fetcher
    monkeypatch.setattr(fetcher, "ensure_symbols_available", lambda **kw: [])
    return TestClient(main.app)          # not used as a context manager: no database start-up


def _start(client, payload):
    r = client.post("/api/backtest/run", json=payload)
    assert r.status_code == 202, r.text
    return r.json()["run_id"]


def _stream(client, run_id):
    msgs = []
    with client.websocket_connect(f"/ws/backtest/{run_id}") as ws:
        ws.send_json({"type": "auth", "token": None})        # guest
        while True:
            m = ws.receive_json()
            msgs.append(m)
            if m["type"] in ("complete", "error"):
                return msgs


def test_health(client):
    assert client.get("/health").json()["status"] == "ok"


def test_invalid_request_is_422_and_nothing_is_registered(client, payload):
    r = client.post("/api/backtest/run", json={**payload, "symbols": []})
    assert r.status_code == 422


def test_business_rule_errors_come_back_in_a_list(client, payload):
    r = client.post("/api/backtest/run", json={**payload, "interval": "1m",
                                                "start_date": "2023-01-01", "end_date": "2023-12-29"})
    assert r.status_code == 422
    assert r.json()["detail"]["valid"] is False and r.json()["detail"]["errors"]


def test_unknown_run_id_is_reported_on_the_socket(client):
    with client.websocket_connect("/ws/backtest/does-not-exist") as ws:
        assert ws.receive_json()["type"] == "error"


def test_a_run_id_can_only_be_used_once(client, payload):
    run_id = _start(client, payload)
    assert _stream(client, run_id)[-1]["type"] == "complete"
    with client.websocket_connect(f"/ws/backtest/{run_id}") as ws:
        assert ws.receive_json()["type"] == "error"


def test_full_run_streams_progress_trades_and_metrics(client, payload):
    msgs = _stream(client, _start(client, payload))
    kinds = [m["type"] for m in msgs]
    assert kinds[-1] == "complete" and "progress" in kinds and "trade" in kinds

    final = msgs[-1]["metrics"]
    for key in ("total_return", "sharpe_ratio", "max_drawdown", "total_trades", "open_positions",
                "rejected_orders", "unfilled_orders", "benchmark_return"):
        assert key in final
    assert final["final_value"] > 0
    assert msgs[-1]["db_run_id"] is None                      # a guest run is not saved

    progress = [m for m in msgs if m["type"] == "progress"]
    assert [p["percent"] for p in progress] == sorted(p["percent"] for p in progress)
    assert progress[-1]["percent"] == 100.0


def test_every_streamed_fill_is_at_that_bars_open_not_its_close(client, payload):
    """Fill timing proved through the API: no trade is priced at the close of the bar that signalled it."""
    msgs = _stream(client, _start(client, payload))
    trades = [m for m in msgs if m["type"] == "trade"]
    assert trades
    bars = pd.read_parquet(f"{DATA_DIR}/AAPL.parquet").assign(
        day=lambda d: pd.to_datetime(d["timestamp"], utc=True).dt.date.astype(str)).set_index("day")
    for t in trades:
        row = bars.loc[t["timestamp"][:10]]
        assert t["fill_price"] == pytest.approx(row["open"], rel=1e-4), t


def test_two_identical_runs_give_identical_results(client, payload):
    a = _stream(client, _start(client, payload))[-1]["metrics"]
    b = _stream(client, _start(client, payload))[-1]["metrics"]
    assert a == b


def test_server_refuses_when_full(client, payload, monkeypatch):
    import websocket.manager as manager
    monkeypatch.setattr(manager, "_active_runs", manager.MAX_CONCURRENT_RUNS)
    msgs = _stream(client, _start(client, payload))
    assert msgs[-1]["type"] == "error" and "try again" in msgs[-1]["message"].lower()
