import { BOARD_SIZE } from './grid'

/**
 * Manual daily board overrides, keyed by Eastern calendar date (`YYYY-MM-DD`).
 *
 * Write each board as 4 rows of 4 letters (spaces and lowercase are fine)
 * or a single 16-letter string:
 *
 *   '2026-12-27': [
 *     'M E W I',
 *     'O G G N',
 *     'D E L U',
 *     'B R U H',
 *   ],
 *
 * Any date not listed here automatically uses the default seeded board.
 */
export const CUSTOM_DAILY_BOARDS: Record<string, string | readonly string[]> = {
  // Add date overrides here, e.g.:
  // '2026-12-27': [
  //   'MEWI',
  //   'OGGN',
  //   'DELU',
  //   'BRUH',
  // ],
}

/** Parse a 4x4 board from 4 row strings or a 16-letter string. Returns null if invalid. */
export function parseCustomDailyBoard(
  raw: string | readonly string[],
): string[][] | null {
  const letters = (typeof raw === 'string' ? raw : raw.join(''))
    .replace(/\s+/g, '')
    .toUpperCase()
  if (!/^[A-Z]{16}$/.test(letters)) return null

  return Array.from({ length: BOARD_SIZE }, (_, r) =>
    Array.from({ length: BOARD_SIZE }, (_, c) => letters[r * BOARD_SIZE + c]!),
  )
}
