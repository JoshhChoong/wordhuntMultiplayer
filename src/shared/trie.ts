import { DICTIONARY } from './dictionary'
import { scoreWord } from './scoring'
import { MIN_BOARD_WORDS } from './types'
import type { TileCoord } from './types'

export { scoreWord }

/** Classic Boggle dice faces (Qu represented as Q) */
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

export function getDictionaryTrie(): Trie {
  if (cachedTrie) return cachedTrie
  const trie = new Trie()
  for (const w of DICTIONARY) {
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

/** Deal a random 4x4 board from classic Boggle dice */
export function dealBoard(): string[][] {
  const dice = shuffle(BOGGLE_DICE)
  const board: string[][] = []
  for (let r = 0; r < 4; r++) {
    const row: string[] = []
    for (let c = 0; c < 4; c++) {
      const face = dice[r * 4 + c]
      const letter = face[Math.floor(Math.random() * face.length)]
      row.push(letter === 'Q' ? 'Qu' : letter)
    }
    board.push(row)
  }
  return board
}

function letterChars(cell: string): string {
  // Qu die contributes both letters
  return cell === 'Qu' ? 'qu' : cell.toLowerCase()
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

  // Build expected letter sequence from path (Qu counts as one tile → "qu")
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

export function createRoomCode(length = 4): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ'
  let code = ''
  for (let i = 0; i < length; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)]
  }
  return code
}
