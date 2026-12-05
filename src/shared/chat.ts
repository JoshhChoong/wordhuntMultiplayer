import type { ChatMessage } from './types'

const MAX_CHAT_LENGTH = 160
const CHAT_HISTORY = 80

/** Collapse whitespace and cap the length. Empty if nothing is left to send. */
export function cleanChatText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_CHAT_LENGTH)
}

/** `idPrefix` separates a client's optimistic echo ("local") from the server's copy. */
export function chatMessage(
  playerId: string,
  name: string,
  text: string,
  idPrefix = playerId,
): ChatMessage {
  const at = Date.now()
  const id = `${idPrefix}-${at}-${Math.random().toString(36).slice(2, 6)}`
  return { id, playerId, name, text, at }
}

/** History with `message` added, trimmed to the most recent messages. */
export function appendChat(chat: ChatMessage[], message: ChatMessage): ChatMessage[] {
  return [...chat, message].slice(-CHAT_HISTORY)
}
