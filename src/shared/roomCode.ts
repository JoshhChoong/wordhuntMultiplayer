import { ROOM_CODE_ALPHABET } from './types'

export const ROOM_CODE_LENGTH = 4

export function createRoomCode(length = ROOM_CODE_LENGTH): string {
  let code = ''
  for (let i = 0; i < length; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)]
  }
  return code
}

/** Uppercase letters only, cut to code length. Shorter than a full code if `raw` was. */
export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, ROOM_CODE_LENGTH)
}
