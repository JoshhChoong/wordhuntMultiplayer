import {
  DAILY_EPOCH,
  dailyDateKey,
  isCurrentDailyResult,
} from '../shared/dailyChallenge'

/** v1 key left behind on purpose — wiped once, then ignored. */
const LEGACY_RESULT_KEY = 'wordhunt_daily_result'
const RESULT_KEY = `wordhunt_daily_result_${DAILY_EPOCH}`
const CLIENT_KEY = 'wordhunt_daily_client'
const WIPE_FLAG_KEY = `wordhunt_daily_wiped_${DAILY_EPOCH}`

export interface StoredDailyResult {
  date: string
  score: number
  name: string
  wordsFound: string[]
  longestWord: string
  board: string[][]
  allPossibleWords: string[]
  missedWords: string[]
  finishedAt: number
  /** Daily epoch this run belongs to (Eastern v2+, etc.) */
  epoch?: string
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

/** One-time wipe of pre-Eastern / UTC-era local daily saves. */
function wipeLegacyDailyStateOnce() {
  try {
    if (localStorage.getItem(WIPE_FLAG_KEY)) return
    localStorage.removeItem(LEGACY_RESULT_KEY)
    // Also drop any half-written v2 save from before this ship, if present
    // with a mismatched board — loadDailyResult still validates boards.
    localStorage.setItem(WIPE_FLAG_KEY, '1')
  } catch {
    /* private mode */
  }
}

wipeLegacyDailyStateOnce()

/** Stable anonymous id so the server can ignore duplicate daily submissions. */
export function dailyClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_KEY)
    if (existing) return existing
    const id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `c-${Date.now()}-${Math.random().toString(36).slice(2)}`
    localStorage.setItem(CLIENT_KEY, id)
    return id
  } catch {
    return `c-${Date.now()}`
  }
}

export function clearDailyResult() {
  try {
    localStorage.removeItem(RESULT_KEY)
    localStorage.removeItem(LEGACY_RESULT_KEY)
  } catch {
    /* private mode */
  }
}

/**
 * Today's completed run, if any. Clears stale saves (wrong Eastern day, or an
 * old UTC-keyed save whose date string collides but board does not match).
 */
export function loadDailyResult(
  date = dailyDateKey(),
): StoredDailyResult | null {
  wipeLegacyDailyStateOnce()
  const stored = readJson<StoredDailyResult>(RESULT_KEY)
  if (!stored) return null
  if (stored.epoch != null && stored.epoch !== DAILY_EPOCH) {
    clearDailyResult()
    return null
  }
  if (!isCurrentDailyResult(stored, date)) {
    clearDailyResult()
    return null
  }
  return stored
}

export function saveDailyResult(result: StoredDailyResult) {
  try {
    localStorage.setItem(
      RESULT_KEY,
      JSON.stringify({ ...result, epoch: DAILY_EPOCH }),
    )
  } catch {
    /* private mode / quota */
  }
}

export function hasCompletedDaily(date = dailyDateKey()): boolean {
  return loadDailyResult(date) !== null
}
