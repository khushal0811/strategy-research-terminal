"""
The walk-forward optimizer, offline: request validation, the endpoint, the thread seam,
and the WebSocket stream. Market data is the synthetic Parquet written by conftest
(2022-01-03 to 2023-12-29), and only the network download is replaced.
"""
import inspect
import threading
from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

import main
from engine.strategy import STRATEGY_REGISTRY
from optimize.params import PARAM_SPECS, cross_field_error
from optimize.router import validate_optimize_request
from optimize.schemas import OptimizeRequestSchema
from websocket.manager import _run_optimize_in_thread, _serialize_walk_forward


@pytest.fixture
def opt_payload(payload):
    p = {k: v for k, v in payload.items() if k != "strategy"}
    return {**p,
            "strategy": {"type": "rsi", "grid": {"period": [7, 14], "oversold": [25, 30]}},
            "train_days": 250, "test_days": 90, "objective": "sharpe_ratio", "top_n": 3}


@pytest.fixture
def client(monkeypatch):
    import pipeline.fetcher as fetcher
    monkeypatch.setattr(fetcher, "ensure_symbols_available", lambda **kw: [])
    return TestClient(main.app)


def _req(opt_payload, **over):
    return OptimizeRequestSchema.model_validate({**opt_payload, **over})


# ---------------------------------------------------------------------------
# The parameter rules agree with the engine
# ---------------------------------------------------------------------------

def test_every_strategy_has_rules_and_the_defaults_match_the_engine_constructors():
    assert set(PARAM_SPECS) == set(STRATEGY_REGISTRY)
    for name, cls in STRATEGY_REGISTRY.items():
        sig = {p: v.default for p, v in inspect.signature(cls.__init__).parameters.items() if p != "self"}
        assert set(PARAM_SPECS[name]) == set(sig), name
        for param, spec in PARAM_SPECS[name].items():
            assert spec["default"] == sig[param], f"{name}.{param}"


def test_default_parameters_pass_their_own_cross_field_rules():
    for name, specs in PARAM_SPECS.items():
        assert cross_field_error(name, {}) is None, name


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------

def test_a_good_request_reports_combos_and_folds(opt_payload):
    errors, combos, folds = validate_optimize_request(_req(opt_payload))
    assert errors == [] and combos == 4 and folds >= 4


def test_unknown_parameter_key_is_rejected_with_the_valid_keys(opt_payload):
    req = _req(opt_payload, strategy={"type": "rsi", "grid": {"lookback": [5]}})
    errors, *_ = validate_optimize_request(req)
    assert any("lookback" in e and "period" in e for e in errors)


def test_grid_over_max_combos_is_rejected(opt_payload):
    req = _req(opt_payload, max_combos=3)
    errors, *_ = validate_optimize_request(req)
    assert any("over the limit of 3" in e for e in errors)


def test_cross_field_violations_are_reported(opt_payload):
    req = _req(opt_payload, strategy={"type": "macd", "grid": {"fast": [8, 30], "slow": [26]}})
    errors, *_ = validate_optimize_request(req)
    assert any("fast" in e and "slow" in e for e in errors)


def test_bad_values_are_rejected(opt_payload):
    for grid in ({"period": [0, 7]}, {"period": [7.5]}, {"period": ["x"]}, {"period": []}, {"oversold": [120]}):
        errors, *_ = validate_optimize_request(_req(opt_payload, strategy={"type": "rsi", "grid": grid}))
        assert errors, grid


def test_unknown_objective_and_too_short_a_range_are_rejected(opt_payload):
    errors, *_ = validate_optimize_request(_req(opt_payload, objective="vibes"))
    assert any("objective" in e for e in errors)
    errors, *_ = validate_optimize_request(_req(opt_payload, train_days=2000))
    assert any("too short" in e for e in errors)


def test_whole_number_floats_are_accepted_for_int_parameters(opt_payload):
    errors, *_ = validate_optimize_request(
        _req(opt_payload, strategy={"type": "rsi", "grid": {"period": [7.0, 14.0]}}))
    assert errors == []


# ---------------------------------------------------------------------------
# The endpoint
# ---------------------------------------------------------------------------

def test_endpoint_returns_202_with_a_run_id_and_the_counts(client, opt_payload):
    r = client.post("/api/optimize/run", json=opt_payload)
    assert r.status_code == 202, r.text
    body = r.json()
    assert body["status"] == "queued" and body["run_id"]
    assert body["combos"] == 4
    assert body["estimated_runs"] == body["combos"] * body["folds"] + body["folds"]


def test_endpoint_refuses_a_bad_grid_with_a_list_of_errors(client, opt_payload):
    r = client.post("/api/optimize/run", json={**opt_payload, "strategy": {"type": "rsi", "grid": {"nope": [1]}}})
    assert r.status_code == 422
    assert r.json()["detail"]["valid"] is False and r.json()["detail"]["errors"]


def test_endpoint_refuses_the_removed_custom_strategy_type(client, opt_payload):
    r = client.post("/api/optimize/run", json={**opt_payload, "strategy": {"type": "custom", "grid": {}}})
    assert r.status_code == 422


def test_unknown_run_id_is_reported_on_the_socket(client):
    with client.websocket_connect("/ws/optimize/does-not-exist") as ws:
        assert ws.receive_json()["type"] == "error"


# ---------------------------------------------------------------------------
# The walk-forward wrapper and the stream
# ---------------------------------------------------------------------------

def test_the_thread_wrapper_runs_walk_forward_on_synthetic_data(opt_payload):
    msgs = []
    out = _run_optimize_in_thread(_req(opt_payload), msgs.append, threading.Event())
    assert out["ok"], out
    result = out["result"]
    assert result["folds"] and result["summary"]["combos_per_fold"] == 4
    assert len(result["summary"]["top_combinations"]) == 3
    assert [m["type"] for m in msgs].count("fold") == len(result["folds"])
    assert {"phase", "fold", "total_folds", "combo", "total_combos"} <= set(msgs[0])
    import json
    json.dumps(result, allow_nan=False)                        # JSON-safe for the browser and the DB


def test_a_cancelled_run_reports_cancellation(opt_payload):
    stop = threading.Event()
    stop.set()
    out = _run_optimize_in_thread(_req(opt_payload), lambda m: None, stop)
    assert out == {"ok": False, "error": "Optimization cancelled."}


def test_the_stream_sends_progress_then_folds_then_complete(client, opt_payload):
    run_id = client.post("/api/optimize/run", json=opt_payload).json()["run_id"]
    msgs = []
    with client.websocket_connect(f"/ws/optimize/{run_id}") as ws:
        ws.send_json({"type": "auth", "token": None})          # guest: the run is not saved
        while True:
            m = ws.receive_json()
            msgs.append(m)
            if m["type"] in ("complete", "error"):
                break
    assert msgs[-1]["type"] == "complete", msgs[-1]
    kinds = [m["type"] for m in msgs]
    assert kinds[0] == "progress" and kinds.count("fold") == len(msgs[-1]["folds"])
    assert msgs[-1]["db_run_id"] is None
    assert msgs[-1]["summary"]["objective"] == "sharpe_ratio"
    # a run_id is consumed exactly once
    with client.websocket_connect(f"/ws/optimize/{run_id}") as ws:
        assert ws.receive_json()["type"] == "error"


# ---------------------------------------------------------------------------
# Run History mapping
# ---------------------------------------------------------------------------

def test_an_optimization_row_maps_onto_the_shared_history_shape():
    from runs.router import _optimize_detail
    row = SimpleNamespace(
        id=uuid4(), created_at=datetime.now(timezone.utc), symbols=["AAPL"], strategy_type="rsi",
        start_date=datetime(2022, 1, 3).date(), end_date=datetime(2023, 12, 29).date(), interval="1d",
        initial_capital=100000.0, status="complete", objective="sharpe_ratio",
        summary={"stitched_test_return": 0.12, "mean_test_objective": 0.4, "objective_degradation": 0.8},
        folds=[{"test_trades": 3}, {"test_trades": 4}], grid={"period": [7, 14]}, strategy_params={},
        position_sizing="percentage", position_size=20.0, risk_per_trade=0.02, benchmark_symbol="SPY",
        train_days=250, test_days=90, anchored=False, embargo_days=0, max_combos=200,
        warnings={"warnings": ["w"], "unused_tail_days": 4},
    )
    d = _optimize_detail(row)
    assert d.kind == "optimize" and d.total_return == 0.12 and d.total_trades == 7
    assert d.warnings == ["w"] and d.unused_tail_days == 4 and d.grid == {"period": [7, 14]}
