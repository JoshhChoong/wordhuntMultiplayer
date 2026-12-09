import { describe, expect, it } from 'vitest'
import { BRAINROT_WORD_LIST, BRAINROT_WORDS } from './brainrotWords'
import { getDictionaryTrie } from './trie'

describe('brainrot words', () => {
  it('keeps a separate lowercase 3-8 letter map', () => {
    expect(BRAINROT_WORD_LIST.length).toBeGreaterThan(0)
    expect(BRAINROT_WORD_LIST.every((w) => /^[a-z]{3,8}$/.test(w))).toBe(true)
    for (const word of BRAINROT_WORD_LIST) {
      expect(BRAINROT_WORDS[word]?.trim()).toBeTruthy()
    }
  })

  it('is concatenated into the shared dictionary trie at runtime', () => {
    const trie = getDictionaryTrie()
    for (const word of ['skibidi', 'rizz', 'delulu', 'omegalul', 'bruh']) {
      expect(trie.has(word), word).toBe(true)
    }
  })
})
