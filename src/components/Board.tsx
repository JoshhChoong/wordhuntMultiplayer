import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useGameStore } from '../store/gameStore'
import {
  invalidWordColorCss,
  scorePopColorCss,
} from '../shared/scorePopColor'
import type { TileCoord } from '../shared/types'

const GRID = 4

function keyOf([r, c]: TileCoord) {
  return `${r},${c}`
}

function dist(ax: number, ay: number, bx: number, by: number) {
  return Math.hypot(ax - bx, ay - by)
}

interface TileGeom {
  cx: number
  cy: number
  hitR: number
  coord: TileCoord
}

export function Board() {
  const state = useGameStore((s) => s.state)
  const yourId = useGameStore((s) => s.yourId)
  const submitWord = useGameStore((s) => s.submitWord)
  const lastWordResult = useGameStore((s) => s.lastWordResult)

  const board = state?.board
  const you = state?.players.find((p) => p.id === yourId)
  const isSpectator = you?.status === 'eliminated'
  const canPlay = state?.phase === 'playing' && !isSpectator && !!board

  const containerRef = useRef<HTMLDivElement>(null)
  const tileEls = useRef<(HTMLDivElement | null)[]>([])
  const [path, setPath] = useState<TileCoord[]>([])
  const pathRef = useRef<TileCoord[]>([])
  const [centers, setCenters] = useState<TileGeom[]>([])
  const centersRef = useRef<TileGeom[]>([])
  const [feedback, setFeedback] = useState<{
    id: number
    ok: boolean
    word: string
    points?: number
    reason?: string
  } | null>(null)
  const [boardFlash, setBoardFlash] = useState(false)
  const prevBoardKey = useRef<string | null>(null)
  const dragging = useRef(false)
  const activePointer = useRef<number | null>(null)
  const feedbackClearGen = useRef(0)

  const setPathBoth = useCallback((next: TileCoord[] | ((prev: TileCoord[]) => TileCoord[])) => {
    setPath((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next
      pathRef.current = resolved
      return resolved
    })
  }, [])

  const measure = useCallback(() => {
    const root = containerRef.current
    if (!root || !board) return
    const rootBox = root.getBoundingClientRect()
    const geoms: TileGeom[] = []
    for (let i = 0; i < GRID * GRID; i++) {
      const el = tileEls.current[i]
      if (!el) continue
      const box = el.getBoundingClientRect()
      const cx = box.left + box.width / 2 - rootBox.left
      const cy = box.top + box.height / 2 - rootBox.top
      // ~70% of tile radius for crisp diagonal swipes
      const hitR = (Math.min(box.width, box.height) / 2) * 0.7
      geoms.push({ cx, cy, hitR, coord: [Math.floor(i / GRID), i % GRID] })
    }
    centersRef.current = geoms
    setCenters(geoms)
  }, [board])

  useEffect(() => {
    measure()
    const onResize = () => measure()
    window.addEventListener('resize', onResize)
    window.visualViewport?.addEventListener('resize', onResize)
    // Remeasure after layout paint (fonts / flex settle)
    const raf = requestAnimationFrame(() => measure())
    return () => {
      window.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('resize', onResize)
      cancelAnimationFrame(raf)
    }
  }, [measure, board])

  useEffect(() => {
    if (!lastWordResult) {
      setFeedback(null)
      return
    }
    // Newest result wins: bump generation, remount toast (new key), restart fade
    const id = ++feedbackClearGen.current
    setFeedback({
      id,
      ok: lastWordResult.ok,
      word: lastWordResult.word,
      points: lastWordResult.points,
      reason: lastWordResult.reason,
    })
    const t = window.setTimeout(() => {
      // Only the latest notification may clear the strip
      setFeedback((current) => (current?.id === id ? null : current))
    }, 1400)
    return () => clearTimeout(t)
  }, [lastWordResult])

  const wave = state?.wave ?? 0
  useEffect(() => {
    if (!board) return
    const grid = board.flat().join('')
    const key = `${wave}:${grid}`
    const prev = prevBoardKey.current
    prevBoardKey.current = key
    if (!prev) return
    const prevWave = Number(prev.split(':')[0])
    const prevGrid = prev.slice(prev.indexOf(':') + 1)
    if (wave > prevWave && grid !== prevGrid) {
      // New-board banner owns the strip — drop lingering word toasts so they don't stack
      setFeedback(null)
      setBoardFlash(true)
      const t = window.setTimeout(() => setBoardFlash(false), 1600)
      return () => window.clearTimeout(t)
    }
  }, [board, wave])

  const letterAt = (coord: TileCoord) => {
    if (!board) return ''
    return board[coord[0]][coord[1]]
  }

  const currentWord = path.map(letterAt).join('')

  const hitTest = (clientX: number, clientY: number): TileGeom | null => {
    const root = containerRef.current
    if (!root) return null
    const box = root.getBoundingClientRect()
    const x = clientX - box.left
    const y = clientY - box.top
    let best: TileGeom | null = null
    let bestD = Infinity
    for (const g of centersRef.current) {
      const d = dist(x, y, g.cx, g.cy)
      if (d <= g.hitR && d < bestD) {
        best = g
        bestD = d
      }
    }
    return best
  }

  const isAdjacent = (a: TileCoord, b: TileCoord) =>
    Math.abs(a[0] - b[0]) <= 1 &&
    Math.abs(a[1] - b[1]) <= 1 &&
    !(a[0] === b[0] && a[1] === b[1])

  const extendPath = (coord: TileCoord) => {
    const prev = pathRef.current
    if (prev.length === 0) {
      setPathBoth([coord])
      return
    }
    const last = prev[prev.length - 1]
    if (last[0] === coord[0] && last[1] === coord[1]) return

    // Drag backward: pop last tile
    if (
      prev.length >= 2 &&
      prev[prev.length - 2][0] === coord[0] &&
      prev[prev.length - 2][1] === coord[1]
    ) {
      setPathBoth(prev.slice(0, -1))
      return
    }

    if (prev.some((p) => p[0] === coord[0] && p[1] === coord[1])) return
    if (!isAdjacent(last, coord)) return
    setPathBoth([...prev, coord])
  }

  const finishPath = () => {
    dragging.current = false
    activePointer.current = null
    const prev = pathRef.current
    if (prev.length >= 3 && board) {
      const word = prev
        .map((c) => board[c[0]][c[1]])
        .join('')
        .toLowerCase()
      submitWord(word, prev)
    }
    setPathBoth([])
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!canPlay) return
    // One finger only — ignore secondary touches
    if (activePointer.current !== null && activePointer.current !== e.pointerId) return
    e.preventDefault()
    activePointer.current = e.pointerId
    containerRef.current?.setPointerCapture(e.pointerId)
    dragging.current = true
    measure()
    const hit = hitTest(e.clientX, e.clientY)
    setPathBoth(hit ? [hit.coord] : [])
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current || !canPlay) return
    if (activePointer.current !== e.pointerId) return
    e.preventDefault()
    const hit = hitTest(e.clientX, e.clientY)
    if (hit) extendPath(hit.coord)
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointer.current !== null && e.pointerId !== activePointer.current) return
    if (!dragging.current) return
    try {
      containerRef.current?.releasePointerCapture(e.pointerId)
    } catch {
      /* already released */
    }
    finishPath()
  }

  if (!board) {
    return (
      <div className="flex aspect-square max-h-[min(100vw-2rem,28rem)] items-center justify-center rounded-2xl bg-ink/5 text-ink/40">
        Waiting for board…
      </div>
    )
  }

  const pathSet = new Set(path.map(keyOf))
  const svgPoints = path
    .map((c) => {
      const g = centers.find((x) => x.coord[0] === c[0] && x.coord[1] === c[1])
      return g ? `${g.cx},${g.cy}` : null
    })
    .filter(Boolean)
    .join(' ')

  const feedbackStyle = feedback
    ? feedback.ok && feedback.points != null
      ? scorePopColorCss(feedback.word.length)
      : invalidWordColorCss()
    : null

  // svh (not dvh): stable when mobile browser chrome shows/hides after a swipe.
  // Reserve HUD + always-visible standings + word strip above the square grid.
  const boardMax = 'min(100%, 24rem, calc(100svh - 22rem))'

  return (
    <div
      className="relative mx-auto w-full"
      style={{ maxWidth: boardMax }}
    >
      {/* Fixed-height word strip — never grows/shrinks with feedback */}
      <div className="relative mb-2 h-16 shrink-0 overflow-hidden">
        {isSpectator && (
          <div className="absolute inset-x-0 top-0 z-20 flex h-7 items-center justify-center rounded-lg bg-ink/80 px-3 text-center text-xs font-semibold text-cream">
            Spectator mode — watching live
          </div>
        )}
        {boardFlash && (
          <div
            className="absolute inset-x-0 top-0 z-20 flex h-7 items-center justify-center rounded-lg bg-ember px-3 text-center text-xs font-bold uppercase tracking-wide text-white shadow-lg shadow-ember/30"
            role="status"
          >
            New board — wave {state?.wave}
          </div>
        )}
        <p
          className={`absolute inset-0 flex items-center justify-center text-center font-display text-xl uppercase tracking-wide text-ink sm:text-2xl ${
            feedback || boardFlash || isSpectator ? 'invisible' : ''
          }`}
        >
          {currentWord || '\u00a0'}
        </p>
        {/* Mutually exclusive with boardFlash — both were absolute and overlapped */}
        {feedback && !boardFlash && (
          <div
            key={feedback.id}
            className="word-result-toast pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
            role="status"
          >
            {feedback.ok ? (
              <div
                className="flex max-h-full w-full items-center justify-center gap-3 rounded-xl px-4 py-2 sm:gap-4"
                style={feedbackStyle ?? undefined}
              >
                <span className="font-display text-xl font-bold uppercase tracking-wide sm:text-2xl">
                  {feedback.word}
                </span>
                <span className="font-display text-2xl font-bold tabular-nums sm:text-3xl">
                  +{feedback.points ?? 0}
                </span>
              </div>
            ) : (
              <div
                className="flex max-h-full w-full flex-col items-center justify-center rounded-xl px-4 py-1.5"
                style={feedbackStyle ?? undefined}
              >
                <span className="font-display text-xl font-bold uppercase tracking-wide sm:text-2xl">
                  {feedback.word}
                </span>
                <span className="text-xs font-semibold uppercase tracking-wider opacity-95 sm:text-sm">
                  {feedback.reason ?? 'Invalid'}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div
        ref={containerRef}
        className="board-surface relative aspect-square w-full select-none"
        style={{
          touchAction: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
          overscrollBehavior: 'none',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {/* Path drawn under tiles so letters stay legible */}
        <svg
          className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible"
          aria-hidden
        >
          {svgPoints && (
            <polyline
              points={svgPoints}
              fill="none"
              stroke="rgba(232, 93, 58, 0.85)"
              strokeWidth={5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {path.map((c, idx) => {
            const g = centers.find(
              (x) => x.coord[0] === c[0] && x.coord[1] === c[1],
            )
            if (!g) return null
            return <circle key={idx} cx={g.cx} cy={g.cy} r={7} fill="#E85D3A" />
          })}
        </svg>

        <div className="relative z-10 grid h-full grid-cols-4 grid-rows-4 gap-1.5 sm:gap-3">
          {board.flatMap((row, r) =>
            row.map((letter, c) => {
              const i = r * GRID + c
              const active = pathSet.has(keyOf([r, c]))
              return (
                <div
                  key={`${r}-${c}`}
                  ref={(el) => {
                    tileEls.current[i] = el
                  }}
                  className={`flex items-center justify-center rounded-xl font-display text-[clamp(1.25rem,6vw,1.875rem)] font-semibold shadow-sm sm:rounded-2xl ${
                    active
                      ? 'scale-[1.04] bg-ember text-white'
                      : 'bg-tile text-ink'
                  } ${isSpectator ? 'opacity-70' : ''}`}
                >
                  {letter}
                </div>
              )
            }),
          )}
        </div>
      </div>
    </div>
  )
}
