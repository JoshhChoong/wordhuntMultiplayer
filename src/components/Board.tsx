import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useGameStore } from '../store/gameStore'
import {
  BOARD_SIZE,
  CELLS,
  isAdjacent,
  sameTile,
  tileKey,
} from '../shared/grid'
import {
  invalidWordColorCss,
  scorePopColorCss,
} from '../shared/scorePopColor'
import type { TileCoord } from '../shared/types'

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
    CELLS.forEach((coord, i) => {
      const el = tileEls.current[i]
      if (!el) return
      const box = el.getBoundingClientRect()
      const cx = box.left + box.width / 2 - rootBox.left
      const cy = box.top + box.height / 2 - rootBox.top
      // ~70% of tile radius for crisp diagonal swipes
      const hitR = (Math.min(box.width, box.height) / 2) * 0.7
      geoms.push({ cx, cy, hitR, coord })
    })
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

  const spell = (tiles: TileCoord[]) =>
    board ? tiles.map(([r, c]) => board[r][c]).join('') : ''
  const currentWord = spell(path)

  const hitTest = (clientX: number, clientY: number): TileGeom | null => {
    const root = containerRef.current
    if (!root) return null
    const box = root.getBoundingClientRect()
    const x = clientX - box.left
    const y = clientY - box.top
    let best: TileGeom | null = null
    let bestD = Infinity
    for (const g of centersRef.current) {
      const d = Math.hypot(x - g.cx, y - g.cy)
      if (d <= g.hitR && d < bestD) {
        best = g
        bestD = d
      }
    }
    return best
  }

  const extendPath = (coord: TileCoord) => {
    const prev = pathRef.current
    if (prev.length === 0) {
      setPathBoth([coord])
      return
    }
    const last = prev[prev.length - 1]
    if (sameTile(last, coord)) return

    // Drag backward: pop last tile
    if (prev.length >= 2 && sameTile(prev[prev.length - 2], coord)) {
      setPathBoth(prev.slice(0, -1))
      return
    }

    if (prev.some((p) => sameTile(p, coord))) return
    if (!isAdjacent(last, coord)) return
    setPathBoth([...prev, coord])
  }

  const finishPath = () => {
    dragging.current = false
    activePointer.current = null
    const prev = pathRef.current
    if (prev.length >= 3 && board) submitWord(spell(prev).toLowerCase(), prev)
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

  const pathSet = new Set(path.map(tileKey))
  /** On-screen centres of the tiles in the path, for drawing the line through them */
  const pathGeoms = path.flatMap(
    (coord) => centers.find((g) => sameTile(g.coord, coord)) ?? [],
  )
  const svgPoints = pathGeoms.map((g) => `${g.cx},${g.cy}`).join(' ')

  const feedbackStyle = feedback
    ? feedback.ok && feedback.points != null
      ? scorePopColorCss(feedback.word.length)
      : invalidWordColorCss()
    : null

  // Largest square that fits the space the match layout leaves (its size
  // container), after the 4.5rem word strip above the grid.
  const boardSize = 'min(100cqw, 24rem, 100cqh - 4.5rem)'

  return (
    <div
      className="relative mx-auto w-full max-w-[24rem]"
      style={{ width: boardSize }}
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
          {pathGeoms.map((g, i) => (
            <circle key={i} cx={g.cx} cy={g.cy} r={7} fill="#E85D3A" />
          ))}
        </svg>

        <div className="relative z-10 grid h-full grid-cols-4 grid-rows-4 gap-1.5 sm:gap-3">
          {board.flatMap((row, r) =>
            row.map((letter, c) => {
              const i = r * BOARD_SIZE + c
              const active = pathSet.has(tileKey([r, c]))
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
