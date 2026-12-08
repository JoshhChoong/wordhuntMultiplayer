import { dailyDateKey } from '../shared/dailyChallenge'

const RESULT_KEY = 'wordhunt_daily_result'
const CLIENT_KEY = 'wordhunt_daily_client'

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

export function loadDailyResult(
  date = dailyDateKey(),
): StoredDailyResult | null {
  const stored = readJson<StoredDailyResult>(RESULT_KEY)
  if (!stored || stored.date !== date) return null
  return stored
}

export function saveDailyResult(result: StoredDailyResult) {
  try {
    localStorage.setItem(RESULT_KEY, JSON.stringify(result))
  } catch {
    /* private mode / quota */
  }
}

export function hasCompletedDaily(date = dailyDateKey()): boolean {
  return loadDailyResult(date) !== null
}
