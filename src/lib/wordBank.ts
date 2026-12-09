import { useSyncExternalStore } from 'react'
import { BRAINROT_WORDS } from '../shared/brainrotWords'
import wordBankUrl from '../shared/wordbank.json?url'

/** word -> definition for every playable word (built by scripts/build-wordbank.mjs). */
type WordBank = Record<string, string>

const CACHE_NAME = 'wordbank'
const hasOwn = Object.prototype.hasOwnProperty

let bank: WordBank | null = null
let loading = false
const listeners = new Set<() => void>()

/** Scrabble bank plus runtime slang extras (brainrot overrides on key clash). */
function withExtras(loaded: WordBank): WordBank {
  return { ...loaded, ...BRAINROT_WORDS }
}

/** Cache Storage needs a secure context and can be blocked (e.g. private browsing). */
async function openCache(): Promise<Cache | null> {
  // Only production URLs are content-hashed, so only those are safe to keep forever.
  if (!import.meta.env.PROD || !('caches' in globalThis)) return null
  try {
    return await caches.open(CACHE_NAME)
  } catch {
    return null
  }
}

/** Download the bank once per version; later visits read it straight from disk. */
async function fetchWordBank(): Promise<WordBank> {
  const cache = await openCache()
  const cached = await cache?.match(wordBankUrl)
  if (cached) return cached.json()

  const response = await fetch(wordBankUrl)
  if (!response.ok) throw new Error(`Word bank request failed (${response.status})`)
  const copy = response.clone()
  // Parse before caching so an error page served with a 200 is never stored.
  const loaded = (await response.json()) as WordBank
  if (cache) {
    const current = new URL(wordBankUrl, window.location.href).href
    try {
      await cache.put(current, copy)
      for (const request of await cache.keys()) {
        if (request.url !== current) await cache.delete(request)
      }
    } catch {
      /* out of quota: keep playing from memory */
    }
  }
  return loaded
}

/** Start loading the bank into memory. Safe to call repeatedly; a failed load is retried. */
export function preloadWordBank(): void {
  if (bank || loading) return
  loading = true
  fetchWordBank()
    .then((loaded) => {
      bank = withExtras(loaded)
      for (const listener of listeners) listener()
    })
    .catch(() => {
      /* words are judged by the server until a later call succeeds */
    })
    .finally(() => {
      loading = false
    })
}

/** Whether `word` (lowercase) is playable, or null while the bank is not in memory yet. */
export function isPlayableWord(word: string): boolean | null {
  if (hasOwn.call(BRAINROT_WORDS, word)) return true
  return bank ? hasOwn.call(bank, word) : null
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Definition of `word`, re-rendering once the bank arrives. Undefined if there is none. */
export function useDefinition(word: string | null): string | undefined {
  const loaded = useSyncExternalStore(subscribe, () => bank)
  if (!word) return undefined
  if (hasOwn.call(BRAINROT_WORDS, word)) return BRAINROT_WORDS[word]
  return loaded && hasOwn.call(loaded, word) ? loaded[word] : undefined
}
