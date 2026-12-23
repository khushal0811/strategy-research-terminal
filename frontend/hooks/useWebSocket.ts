import { WsMessage } from '@/types'
import { useAuthStore } from '@/store/authStore'
import { useTerminalStore } from '@/store/terminalStore'

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'ws://127.0.0.1:8000'

interface TerminalStoreActions {
  status: string
  setProgress: (p: number) => void
  setCurrentEquity: (e: number) => void
  appendEquityPoints: (p: { timestamp: string; equity: number }[]) => void
  appendTrades: (t: any[]) => void
  appendDividend: (d: { symbol: string; dividend_per_share: number; timestamp: string }) => void
  setMetrics: (m: any) => void
  setDbRunId: (id: string | null) => void
  setStatus: (s: any) => void
  setError: (msg: string) => void
  setWsRef: (ws: WebSocket | null) => void
}

/**
 * Connects to the backtest WebSocket stream for the given runId.
 * Maps incoming events to Zustand store actions.
 */
export function connectBacktest(runId: string, store: TerminalStoreActions): WebSocket {
  const token = useAuthStore.getState().accessToken
  // The token is NOT put in the URL: URLs end up in proxy, load balancer and browser
  // logs. It is sent as the first message once the socket is open instead.
  const ws = new WebSocket(`${WS_URL}/ws/backtest/${runId}`)
  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'auth', token: token ?? null }))
  }

  // Store active WebSocket reference in Zustand
  store.setWsRef(ws)

  // A run sends one progress message per bar and a message per fill, often hundreds a second.
  // Writing each one to the store re-renders the charts that often and copies the whole
  // equity array every time. Collect them and write at most about 10 times a second instead.
  const FLUSH_MS = 100
  let pendingEquity: { timestamp: string; equity: number }[] = []
  let pendingTrades: any[] = []
  let lastPercent: number | null = null
  let lastEquity: number | null = null
  let flushTimer: ReturnType<typeof setTimeout> | null = null

  const flush = () => {
    if (flushTimer !== null) {
      clearTimeout(flushTimer)
      flushTimer = null
    }
    if (pendingEquity.length > 0) {
      store.appendEquityPoints(pendingEquity)
      pendingEquity = []
    }
    if (pendingTrades.length > 0) {
      store.appendTrades(pendingTrades)
      pendingTrades = []
    }
    if (lastPercent !== null) store.setProgress(lastPercent)
    if (lastEquity !== null) store.setCurrentEquity(lastEquity)
    lastPercent = null
    lastEquity = null
  }
  const scheduleFlush = () => {
    if (flushTimer === null) flushTimer = setTimeout(flush, FLUSH_MS)
  }

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data) as WsMessage

      if (msg.type === 'progress') {
        lastPercent = msg.percent
        lastEquity = msg.equity
        pendingEquity.push({ timestamp: msg.timestamp, equity: msg.equity })
        scheduleFlush()
      } else if (msg.type === 'trade') {
        pendingTrades.push({
          symbol: msg.symbol,
          side: msg.side,
          quantity: msg.quantity,
          fill_price: msg.fill_price,
          timestamp: msg.timestamp,
        })
        scheduleFlush()
      } else if (msg.type === 'dividend') {
        store.appendDividend({
          symbol: msg.symbol,
          dividend_per_share: msg.dividend_per_share,
          timestamp: msg.timestamp,
        })
      } else if (msg.type === 'complete') {
        flush()   // everything streamed so far lands before the run is marked complete
        if (msg.db_run_id) {
          store.setDbRunId(msg.db_run_id)
        }
        store.setMetrics(msg.metrics)
        store.setStatus('complete')
        ws.close()
      } else if (msg.type === 'error') {
        flush()
        store.setError(msg.message)
        ws.close()
      } else if (msg.type === 'status_update') {
        // Handle pause/resume status streamed from backend
        if (msg.status === 'paused' || msg.status === 'running') {
          store.setStatus(msg.status)
        }
      }
    } catch (err) {
      console.error('Failed to parse WebSocket message:', err)
      store.setError('Invalid data received from WebSocket.')
      ws.close()
    }
  }

  ws.onerror = () => {
    store.setError('WebSocket connection error.')
  }

  ws.onclose = () => {
    flush()
    // Clear WebSocket reference on connection close
    store.setWsRef(null)

    // If connection drops before completing normally, report unexpected disconnect
    const currentStatus = useTerminalStore.getState().status
    if (currentStatus === 'running' || currentStatus === 'paused') {
      store.setError('Connection closed unexpectedly.')
    }
  }

  return ws
}
