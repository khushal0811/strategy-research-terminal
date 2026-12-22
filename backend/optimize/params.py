"""
optimize/params.py — Per-strategy parameter rules for the optimizer.

This is the backend copy of the engine-to-UI contract (frontend/constants/strategySchema.ts
is the other copy). The rules are deliberately stricter than the engine constructors, which
only hard-reject a few bad values, so a grid fails here with a clear message instead of
quietly producing meaningless runs.

tests/test_optimize.py checks the defaults below against the engine constructors, so the
two cannot drift apart unnoticed.
"""

from typing import Any, Dict, List, Optional

# kind: "int" | "float" | "enum".  min is exclusive unless min_inclusive is set.
PARAM_SPECS: Dict[str, Dict[str, Dict[str, Any]]] = {
    "moving_average_crossover": {
        "short_window": {"kind": "int",   "default": 5,    "min": 0},
        "long_window":  {"kind": "int",   "default": 20,   "min": 0},
    },
    "momentum": {
        "lookback":  {"kind": "int",   "default": 20,   "min": 0},
        "threshold": {"kind": "float", "default": 0.02, "min": 0, "min_inclusive": True},
    },
    "mean_reversion": {
        "window":  {"kind": "int",   "default": 20,     "min": 0},
        "num_std": {"kind": "float", "default": 2.0,    "min": 0},
        "exit_at": {"kind": "enum",  "default": "mean", "options": ["mean", "upper"]},
    },
    "rsi": {
        "period":     {"kind": "int",   "default": 14,   "min": 0},
        "oversold":   {"kind": "float", "default": 30.0, "min": 0, "max": 100},
        "overbought": {"kind": "float", "default": 70.0, "min": 0, "max": 100},
    },
    "macd": {
        "fast":   {"kind": "int", "default": 12, "min": 0},
        "slow":   {"kind": "int", "default": 26, "min": 0},
        "signal": {"kind": "int", "default": 9,  "min": 0},
    },
    "breakout": {
        "lookback": {"kind": "int", "default": 52, "min": 0},
    },
    "bollinger_bands": {
        "window":         {"kind": "int",   "default": 20,   "min": 0},
        "num_std":        {"kind": "float", "default": 2.0,  "min": 0},
        "squeeze_factor": {"kind": "float", "default": 0.10, "min": 0},
    },
    "dual_momentum": {
        "lookback":     {"kind": "int", "default": 20, "min": 0},
        "avg_lookback": {"kind": "int", "default": 5,  "min": 0},
    },
    "trend_following": {
        "period": {"kind": "int", "default": 50, "min": 0},
    },
    "volume_weighted_mean_reversion": {
        "window":    {"kind": "int",   "default": 20,   "min": 0},
        "threshold": {"kind": "float", "default": 0.02, "min": 0},
    },
}


def check_value(strategy_type: str, name: str, value: Any) -> Optional[str]:
    """Return a message if `value` is not allowed for this parameter, else None."""
    spec = PARAM_SPECS[strategy_type].get(name)
    if spec is None:
        valid = list(PARAM_SPECS[strategy_type])
        return f"Unknown parameter '{name}' for '{strategy_type}': valid keys are {valid}."
    kind = spec["kind"]
    if kind == "enum":
        if value not in spec["options"]:
            return f"'{name}' must be one of {spec['options']}. Got {value!r}."
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return f"'{name}' must be a number. Got {value!r}."
    if value != value or value in (float("inf"), float("-inf")):
        return f"'{name}' must be a finite number."
    if kind == "int" and int(value) != value:
        return f"'{name}' must be a whole number. Got {value}."
    lo = spec.get("min")
    if lo is not None:
        ok = value >= lo if spec.get("min_inclusive") else value > lo
        if not ok:
            return f"'{name}' must be {'>=' if spec.get('min_inclusive') else '>'} {lo}. Got {value}."
    hi = spec.get("max")
    if hi is not None and value >= hi:
        return f"'{name}' must be < {hi}. Got {value}."
    return None


def normalise_value(strategy_type: str, name: str, value: Any) -> Any:
    """Whole-number floats such as 14.0 become ints for int parameters."""
    spec = PARAM_SPECS[strategy_type].get(name)
    if spec and spec["kind"] == "int" and isinstance(value, float):
        return int(value)
    return value


def cross_field_error(strategy_type: str, values: Dict[str, Any]) -> Optional[str]:
    """
    Check the rules that involve more than one parameter. `values` is one full combination:
    fixed parameters merged with one grid point, defaults filled in for anything missing.
    """
    v = {name: spec["default"] for name, spec in PARAM_SPECS[strategy_type].items()}
    v.update(values)
    if strategy_type == "moving_average_crossover" and not v["short_window"] < v["long_window"]:
        return f"short_window ({v['short_window']}) must be less than long_window ({v['long_window']})."
    if strategy_type == "rsi" and not v["oversold"] < v["overbought"]:
        return f"oversold ({v['oversold']}) must be less than overbought ({v['overbought']})."
    if strategy_type == "macd" and not v["fast"] < v["slow"]:
        return f"fast ({v['fast']}) must be less than slow ({v['slow']})."
    return None


def parameter_names(strategy_type: str) -> List[str]:
    return list(PARAM_SPECS[strategy_type])
