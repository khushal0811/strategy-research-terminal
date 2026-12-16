"""Request schema and the business-rule validator."""
from datetime import date, timedelta

import pytest
from pydantic import ValidationError

from api.schemas import BacktestRequestSchema
from validation.config_validator import validate_backtest_request


def req(payload, **over):
    p = {**payload, **over}
    return BacktestRequestSchema.model_validate(p)


def test_a_normal_request_has_no_errors(payload):
    assert validate_backtest_request(req(payload)) == []


@pytest.mark.parametrize("over", [
    {"symbols": []},
    {"start_date": "2023-12-29", "end_date": "2022-01-03"},
    {"end_date": (date.today() + timedelta(days=5)).isoformat()},
    {"initial_capital": 0},
    {"risk_per_trade": 2.0},
    {"position_sizing": "percentage", "position_size": 0.1},      # a fraction passed as a percentage
    {"position_sizing": "percentage", "position_size": 150},
    {"strategy": {"type": "does_not_exist"}},
])
def test_schema_rejects_bad_requests(payload, over):
    with pytest.raises(ValidationError):
        req(payload, **over)


def test_intraday_range_beyond_the_data_limit_is_reported(payload):
    errors = validate_backtest_request(req(payload, interval="1m", start_date="2023-11-01", end_date="2023-12-29"))
    assert any("1m" in e and "7 days" in e for e in errors)


def test_custom_python_strategies_are_refused_by_default(payload):
    errors = validate_backtest_request(
        req(payload, strategy={"type": "custom", "python_code": "class S: pass"}))
    assert any("disabled" in e.lower() for e in errors)


def test_every_preset_the_engine_knows_is_accepted_by_the_api(payload):
    from engine.strategy import STRATEGY_REGISTRY
    for name in STRATEGY_REGISTRY:
        assert validate_backtest_request(req(payload, strategy={"type": name})) == [], name
