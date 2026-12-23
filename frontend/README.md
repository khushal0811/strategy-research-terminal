# Strategy Research Terminal: frontend

The Next.js app for the Strategy Research Platform. See the [terminal README](../README.md) for what the whole app does and how to run it.

## Pages

- `/` landing and sign-in.
- `/terminal` backtests: pick a built-in strategy, type its parameters, and watch the run stream in.
- `/optimizer` walk-forward optimization: grid per parameter, per-fold train and test results, top combinations.
- `/login`, `/register`, `/reset-password` auth.

## Where things live

- `constants/strategySchema.ts` is the single source for every strategy's parameters, defaults, bounds and cross-field rules. The defaults are the engine's constructor defaults, and the backend repeats the rules in `backend/optimize/params.py`; keep the three in step.
- `store/terminalStore.ts` and `store/optimizerStore.ts` hold the two pages' state. Universe, dates and sizing are shared on purpose.
- `hooks/useBacktest.ts`, `hooks/useOptimize.ts` build the requests and map WebSocket messages onto the stores.
- `llm/` holds the prompts for the two AI features (universe picker, report). AI is not used for strategies.

## Develop

```bash
cp .env.example .env.local   # fill in the values
npm install
npm run dev
npm run build                # type-checks and builds
```

This project uses a recent Next.js with breaking changes from older versions; see `AGENTS.md` before changing routing or config.
