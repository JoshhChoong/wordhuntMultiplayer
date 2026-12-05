import {
  BOARD_SIZE,
  CELLS,
  NEIGHBORS,
  isAdjacent,
  isOnBoard,
  tileKey,
} from './grid'
import { getDictionaryTrie, type Trie, type TrieNode } from './trie'
import type { TileCoord } from './types'
import { normalizeWord, sortLongestFirst } from './words'

const MIN_WORD_LENGTH = 3

const unvisited = () =>
  Array.from({ length: BOARD_SIZE }, () => Array<boolean>(BOARD_SIZE).fill(false))

/** Every dictionary word that can be swiped on the board, longest first. */
export function solveBoard(
  board: string[][],
  trie: Trie = getDictionaryTrie(),
): string[] {
  const found = new Set<string>()
  const visited = unvisited()

  function extend(r: number, c: number, node: TrieNode, prefix: string): void {
    const letter = board[r][c].toLowerCase()
    const next = node.children.get(letter)
    if (!next) return
    const word = prefix + letter
    if (next.isWord && word.length >= MIN_WORD_LENGTH) found.add(word)

    visited[r][c] = true
    for (const [nr, nc] of NEIGHBORS[r][c]) {
      if (!visited[nr][nc]) extend(nr, nc, next, word)
    }
    visited[r][c] = false
  }

  for (const [r, c] of CELLS) extend(r, c, trie.root, '')
  return sortLongestFirst([...found])
}

/** Whether `path` stays on the board, moves tile to adjacent tile without reuse, and spells `word`. */
export function validatePath(
  board: string[][],
  word: string,
  path: TileCoord[],
): boolean {
  if (path.length < MIN_WORD_LENGTH) return false

  let spelled = ''
  const seen = new Set<string>()
  for (let i = 0; i < path.length; i++) {
    const [r, c] = path[i]
    const key = tileKey(path[i])
    if (!isOnBoard(path[i]) || seen.has(key)) return false
    seen.add(key)
    if (i > 0 && !isAdjacent(path[i - 1], path[i])) return false
    spelled += board[r][c].toLowerCase()
  }
  return spelled === word.toLowerCase()
}

/** One legal path that spells `word` on the board, for the post-game previews. */
export function findWordPath(
  board: string[][],
  word: string,
): TileCoord[] | null {
  const letters = normalizeWord(word)
  if (letters.length < MIN_WORD_LENGTH) return null
  const path: TileCoord[] = []
  const visited = unvisited()

  /** Try to spell the rest of the word starting at (r, c). */
  function extend(r: number, c: number): boolean {
    if (board[r][c].toLowerCase() !== letters[path.length]) return false
    path.push([r, c])
    if (path.length === letters.length) return true

    visited[r][c] = true
    const spelled = NEIGHBORS[r][c].some(
      ([nr, nc]) => !visited[nr][nc] && extend(nr, nc),
    )
    visited[r][c] = false
    if (!spelled) path.pop()
    return spelled
  }

  return CELLS.some(([r, c]) => extend(r, c)) ? path : null
}
