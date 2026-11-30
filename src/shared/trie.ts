import { DICTIONARY } from './dictionary'
import { scoreWord } from './scoring'
import { MIN_BOARD_WORDS } from './types'
import type { TileCoord } from './types'
import { isAcceptableDictionaryWord } from './wordBankCriteria'

export { scoreWord }

/** Classic Boggle dice faces — Q is a single letter tile (not Qu) */
const BOGGLE_DICE = [
  'AAEEGN',
  'ABBJOO',
  'ACHOPS',
  'AFFKPS',
  'AOOTTW',
  'CIMOTU',
  'DEILRX',
  'DELRVY',
  'DISTTY',
  'EEGHNW',
  'EEINSU',
  'EHRTVW',
  'EIOSST',
  'ELRTTY',
  'HIMNQU',
  'HLNNRZ',
]

const VOWELS = new Set(['A', 'E', 'I', 'O', 'U'])

/** Target rate of boards with ≥1 S (high, but capped under 95%) */
export const BOARD_S_PROBABILITY = 0.9

export function isVowelCell(cell: string): boolean {
  const ch = cell === 'Qu' ? 'Q' : cell.charAt(0).toUpperCase()
  return VOWELS.has(ch)
}

/** Every overlapping 3×3 on a 4×4 board must contain ≥1 vowel (no consonant islands). */
export function hasVowelInEvery3x3(board: string[][]): boolean {
  for (const r0 of [0, 1]) {
    for (const c0 of [0, 1]) {
      let vowel = false
      for (let r = r0; r < r0 + 3; r++) {
        for (let c = c0; c < c0 + 3; c++) {
          if (isVowelCell(board[r][c])) {
            vowel = true
            break
          }
        }
        if (vowel) break
      }
      if (!vowel) return false
    }
  }
  return true
}

export function boardHasLetter(board: string[][], letter: string): boolean {
  const target = letter.toUpperCase()
  for (const row of board) {
    for (const cell of row) {
      const ch = cell === 'Qu' ? 'Q' : cell.toUpperCase()
      if (ch === target) return true
    }
  }
  return false
}

/** Replace one tile with `letter`, preferring non-vowels so 3×3 vowel coverage stays intact. */
export function injectLetter(board: string[][], letter: string): string[][] {
  const next = board.map((row) => [...row])
  const upper = letter.toUpperCase()
  const consonantSlots: Array<[number, number]> = []
  const allSlots: Array<[number, number]> = []
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      allSlots.push([r, c])
      if (!isVowelCell(next[r][c])) consonantSlots.push([r, c])
    }
  }
  const pool = consonantSlots.length > 0 ? consonantSlots : allSlots
  const [r, c] = pool[Math.floor(Math.random() * pool.length)]
  next[r][c] = upper
  return next
}

/** Remove one S (or keep trying) while preserving vowel-in-every-3×3 when possible. */
export function stripOneS(board: string[][]): string[][] {
  const replacements = 'BCDFGHIJKLMNPRTUVWXYZ'
  const slots: Array<[number, number]> = []
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (board[r][c].toUpperCase() === 'S') slots.push([r, c])
    }
  }
  if (slots.length === 0) return board
  shuffle(slots)
  for (const [r, c] of slots) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const next = board.map((row) => [...row])
      next[r][c] =
        replacements[Math.floor(Math.random() * replacements.length)]
      if (hasVowelInEvery3x3(next)) return next
    }
  }
  // Last resort: replace S with E (keeps playability / vowel rule)
  const [r, c] = slots[0]
  const next = board.map((row) => [...row])
  next[r][c] = 'E'
  return next
}

/** Ensure every overlapping 3×3 contains at least one AEIOU. */
export function ensureVowelsInEvery3x3(
  board: string[][],
  rng: () => number = Math.random,
): string[][] {
  const next = board.map((row) => [...row])
  const vowelFaces = ['A', 'E', 'I', 'O', 'U']
  for (let guard = 0; guard < 16 && !hasVowelInEvery3x3(next); guard++) {
    for (const r0 of [0, 1]) {
      for (const c0 of [0, 1]) {
        let vowel = false
        const cells: Array<[number, number]> = []
        for (let r = r0; r < r0 + 3; r++) {
          for (let c = c0; c < c0 + 3; c++) {
            cells.push([r, c])
            if (isVowelCell(next[r][c])) vowel = true
          }
        }
        if (!vowel) {
          const [r, c] = cells[Math.floor(rng() * cells.length)]
          next[r][c] = vowelFaces[Math.floor(rng() * vowelFaces.length)]
        }
      }
    }
  }
  return next
}

/**
 * Apply friendliness rules:
 * - every 3×3 has a vowel
 * - ~BOARD_S_PROBABILITY chance of ≥1 S (capped under 95%)
 */
export function applyBoardFriendliness(
  board: string[][],
  rng: () => number = Math.random,
): string[][] {
  let next = ensureVowelsInEvery3x3(board, rng)

  const wantS = rng() < BOARD_S_PROBABILITY
  const hasS = boardHasLetter(next, 'S')
  if (wantS && !hasS) {
    next = injectLetter(next, 'S')
    next = ensureVowelsInEvery3x3(next, rng)
    // ensureVowels might overwrite the only S in a rare edge case — re-add if needed
    if (!boardHasLetter(next, 'S')) {
      next = injectLetter(next, 'S')
      next = ensureVowelsInEvery3x3(next, rng)
    }
  } else if (!wantS && hasS) {
    for (let guard = 0; boardHasLetter(next, 'S') && guard < 8; guard++) {
      next = stripOneS(next)
    }
    next = ensureVowelsInEvery3x3(next, rng)
  }

  return next
}

const DIRS: TileCoord[] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
]

export class TrieNode {
  children: Map<string, TrieNode> = new Map()
  isWord = false
}

export class Trie {
  root = new TrieNode()

  insert(word: string): void {
    let node = this.root
    for (const ch of word) {
      let next = node.children.get(ch)
      if (!next) {
        next = new TrieNode()
        node.children.set(ch, next)
      }
      node = next
    }
    node.isWord = true
  }

  has(word: string): boolean {
    let node = this.root
    for (const ch of word) {
      const next = node.children.get(ch)
      if (!next) return false
      node = next
    }
    return node.isWord
  }

  /** Returns the node after walking `prefix`, or null if missing */
  walk(prefix: string): TrieNode | null {
    let node = this.root
    for (const ch of prefix) {
      const next = node.children.get(ch)
      if (!next) return null
      node = next
    }
    return node
  }
}

let cachedTrie: Trie | null = null

/** Reset cached trie (tests that swap dictionary criteria). */
export function clearDictionaryTrieCache(): void {
  cachedTrie = null
}

export function getDictionaryTrie(): Trie {
  if (cachedTrie) return cachedTrie
  const trie = new Trie()
  for (const w of DICTIONARY) {
    // Defense in depth: DICTIONARY is pre-filtered, but keep the gate here too.
    if (!isAcceptableDictionaryWord(w)) continue
    trie.insert(w)
  }
  cachedTrie = trie
  return trie
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Deal a random 4x4 board from classic Boggle dice (Q is just Q). */
export function dealBoard(): string[][] {
  const dice = shuffle(BOGGLE_DICE)
  const board: string[][] = []
  for (let r = 0; r < 4; r++) {
    const row: string[] = []
    for (let c = 0; c < 4; c++) {
      const face = dice[r * 4 + c]
      const letter = face[Math.floor(Math.random() * face.length)]
      row.push(letter)
    }
    board.push(row)
  }
  return applyBoardFriendliness(board)
}

function letterChars(cell: string): string {
  // Legacy Qu tiles (if any) still spell "qu"; new boards use plain Q → "q"
  if (cell === 'Qu') return 'qu'
  return cell.toLowerCase()
}

/** DFS solver — find all dictionary words on the board */
export function solveBoard(board: string[][], trie: Trie = getDictionaryTrie()): string[] {
  const found = new Set<string>()
  const n = 4

  function dfs(
    r: number,
    c: number,
    node: TrieNode,
    path: string,
    visited: boolean[][],
  ): void {
    const chars = letterChars(board[r][c])
    let next: TrieNode | null = node
    for (const ch of chars) {
      next = next.children.get(ch) ?? null
      if (!next) return
    }

    const word = path + chars
    if (next.isWord && word.length >= 3) {
      found.add(word)
    }

    visited[r][c] = true
    for (const [dr, dc] of DIRS) {
      const nr = r + dr
      const nc = c + dc
      if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue
      if (visited[nr][nc]) continue
      dfs(nr, nc, next, word, visited)
    }
    visited[r][c] = false
  }

  const visited = Array.from({ length: n }, () => Array(n).fill(false))
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      dfs(r, c, trie.root, '', visited)
    }
  }
  return [...found].sort((a, b) => b.length - a.length || a.localeCompare(b))
}

/** Generate a board with at least `minWords` valid dictionary words */
export function generateValidBoard(
  minWords = MIN_BOARD_WORDS,
  maxAttempts = 80,
): { board: string[][]; words: string[] } {
  const trie = getDictionaryTrie()
  let best: { board: string[][]; words: string[] } | null = null

  for (let i = 0; i < maxAttempts; i++) {
    const board = dealBoard()
    const words = solveBoard(board, trie)
    if (!best || words.length > best.words.length) {
      best = { board, words }
    }
    if (words.length >= minWords) {
      return best
    }
  }
  // Fall back to best attempt even if under threshold
  return best ?? { board: dealBoard(), words: [] }
}

/** Verify path is adjacent (8-dir), no reuse, and spells `word` */
export function validatePath(
  board: string[][],
  word: string,
  path: TileCoord[],
): boolean {
  const normalized = word.toLowerCase()
  if (path.length < 3) return false

  // Build expected letter sequence from path (each tile → its letter(s))
  let spelled = ''
  const seen = new Set<string>()
  for (let i = 0; i < path.length; i++) {
    const [r, c] = path[i]
    if (r < 0 || r > 3 || c < 0 || c > 3) return false
    const key = `${r},${c}`
    if (seen.has(key)) return false
    seen.add(key)

    if (i > 0) {
      const [pr, pc] = path[i - 1]
      if (Math.abs(r - pr) > 1 || Math.abs(c - pc) > 1) return false
      if (r === pr && c === pc) return false
    }

    spelled += letterChars(board[r][c])
  }

  return spelled === normalized
}

/**
 * Find one legal path that spells `word` on the board (8-dir, no reuse).
 * Used for post-game word → connection previews.
 */
export function findWordPath(
  board: string[][],
  word: string,
): TileCoord[] | null {
  const normalized = word.toLowerCase().replace(/[^a-z]/g, '')
  if (normalized.length < 3) return null
  const n = 4

  function dfs(
    r: number,
    c: number,
    index: number,
    path: TileCoord[],
    visited: boolean[][],
  ): TileCoord[] | null {
    const chars = letterChars(board[r][c])
    if (!normalized.startsWith(chars, index)) return null
    const nextIndex = index + chars.length
    const nextPath: TileCoord[] = [...path, [r, c]]
    if (nextIndex === normalized.length) return nextPath

    visited[r][c] = true
    for (const [dr, dc] of DIRS) {
      const nr = r + dr
      const nc = c + dc
      if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue
      if (visited[nr][nc]) continue
      const found = dfs(nr, nc, nextIndex, nextPath, visited)
      if (found) {
        visited[r][c] = false
        return found
      }
    }
    visited[r][c] = false
    return null
  }

  const visited = Array.from({ length: n }, () => Array(n).fill(false))
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const found = dfs(r, c, 0, [], visited)
      if (found) return found
    }
  }
  return null
}

export function createRoomCode(length = 4): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ'
  let code = ''
  for (let i = 0; i < length; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)]
  }
  return code
}
