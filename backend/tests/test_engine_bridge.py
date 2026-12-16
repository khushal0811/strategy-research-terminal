"""The seam between the API and the engine: field mapping and metric serialisation."""
import json

import pytest

from api.schemas import BacktestRequestSchema
from websocket.manager import _build_engine_config, _serialize_metrics


def test_request_fields_reach_the_engine_config(payload):
    req = BacktestRequestSchema.model_validate({**payload, "commission_model": "per_share",
                                                "commission_value": 0.005, "slippage_bps": 7,
                                                "liquidate_at_end": True})
    cfg = _build_engine_config(req)
    assert cfg.symbols == ["AAPL"] and cfg.position_size == 20.0
    assert (cfg.commission_model, cfg.commission_value, cfg.slippage_bps) == ("per_share", 0.005, 7)
    assert cfg.liquidate_at_end is True and cfg.benchmark_symbol == "SPY"
    cfg.validate()                                                # the engine accepts what the API built


def test_custom_strategy_is_refused_at_the_engine_door_too(payload):
    req = BacktestRequestSchema.model_validate({**payload, "strategy": {"type": "custom", "python_code": "x"}})
    with pytest.raises(ValueError, match="disabled"):
        _build_engine_config(req)


def test_serialised_metrics_are_json_safe_and_complete(payload, data_dir):
    from run_backtest import run_backtest_from_config
    cfg = _build_engine_config(BacktestRequestSchema.model_validate(payload))
    out = _serialize_metrics(run_backtest_from_config(cfg, data_dir=data_dir))
    json.dumps(out, allow_nan=False)                              # no NaN or Infinity leaks to the browser
    assert out["skipped_symbols"] == []
