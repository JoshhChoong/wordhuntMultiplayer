import type { TileCoord } from './types'

export const BOARD_SIZE = 4

/** Every tile coordinate, row by row */
export const CELLS: TileCoord[] = Array.from(
  { length: BOARD_SIZE * BOARD_SIZE },
  (_, i) => [Math.floor(i / BOARD_SIZE), i % BOARD_SIZE],
)

export function isOnBoard([r, c]: TileCoord): boolean {
  const last = BOARD_SIZE - 1
  return !(r < 0 || r > last || c < 0 || c > last)
}

export function tileKey([r, c]: TileCoord): string {
  return `${r},${c}`
}

export function sameTile(a: TileCoord, b: TileCoord): boolean {
  return a[0] === b[0] && a[1] === b[1]
}

export function isAdjacent(a: TileCoord, b: TileCoord): boolean {
  const dr = Math.abs(a[0] - b[0])
  const dc = Math.abs(a[1] - b[1])
  return dr <= 1 && dc <= 1 && dr + dc > 0
}

/** NEIGHBORS[r][c]: the up to eight tiles touching (r, c) */
export const NEIGHBORS: TileCoord[][][] = Array.from({ length: BOARD_SIZE }, (_, r) =>
  Array.from({ length: BOARD_SIZE }, (_, c) =>
    CELLS.filter((cell) => isAdjacent([r, c], cell)),
  ),
)

export function copyBoard(board: string[][]): string[][] {
  return board.map((row) => [...row])
}
