"""
optimize/windows.py — Turn "how many folds" and "train days per test day" into window lengths.

The Optimizer page asks for a number of folds K and a ratio r (train days for every test day).
The range then has to hold one train window, the embargo E, and K test windows:

    train + E + K * test = D          (D = days in the range, both ends counted)
    train = r * test

so one test window is floor((D - E) / (r + K)) days and the train window is whatever is left,
which makes the windows tile the range with no unused tail. The frontend has a copy of this
(frontend/lib/walkForward.ts windowsForFolds) for its live preview; this one decides what runs.
"""

import math
from datetime import date
from typing import Optional, Tuple


def windows_for_folds(
    start: date,
    end: date,
    fold_count: int,
    train_test_ratio: float,
    embargo_days: int = 0,
) -> Optional[Tuple[int, int]]:
    """Return (train_days, test_days), or None when the range cannot hold that many folds."""
    if fold_count < 1 or not (train_test_ratio > 0) or embargo_days < 0:
        return None
    total = (end - start).days + 1
    test = math.floor((total - embargo_days) / (train_test_ratio + fold_count))
    train = total - fold_count * test - embargo_days
    if test < 1 or train < 1:
        return None
    return train, test
