import { describe, expect, it } from 'vitest'
import { BRAINROT_WORD_LIST, BRAINROT_WORDS } from './brainrotWords'
import { solveBoard } from './solver'
import { getDictionaryTrie } from './trie'

const EXPECTED_WORDS = [
  'bozo',
  'bruh',
  'bussin',
  'delulu',
  'malding',
  'mewing',
  'mogged',
  'sus',
  'unc',
  'yapping',
]

describe('brainrot words', () => {
  it('contains only the exact configured lowercase 3-8 letter words', () => {
    expect(BRAINROT_WORD_LIST).toEqual(EXPECTED_WORDS)
    expect(BRAINROT_WORD_LIST.every((w) => /^[a-z]{3,8}$/.test(w))).toBe(true)
    for (const word of BRAINROT_WORD_LIST) {
      expect(BRAINROT_WORDS[word]?.trim()).toBeTruthy()
    }
    expect('skibidi' in BRAINROT_WORDS).toBe(false)
    expect('rizz' in BRAINROT_WORDS).toBe(false)
    expect('omegalul' in BRAINROT_WORDS).toBe(false)
  })

  it('is concatenated into the shared dictionary trie at runtime', () => {
    const trie = getDictionaryTrie()
    for (const word of EXPECTED_WORDS) {
      expect(trie.has(word), word).toBe(true)
    }
  })

  it('can be solved and played on a game board', () => {
    const board = [
      ['M', 'E', 'W', 'I'],
      ['O', 'G', 'G', 'N'],
      ['D', 'E', 'L', 'U'],
      ['B', 'R', 'U', 'H'],
    ]
    const solved = solveBoard(board)
    expect(solved).toContain('mewing')
    expect(solved).toContain('mogged')
    expect(solved).toContain('bruh')
  })
})
