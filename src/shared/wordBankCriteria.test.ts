import { describe, expect, it } from 'vitest'
import { DICTIONARY, RAW_DICTIONARY } from './dictionary'
import {
  filterDictionaryWords,
  hasPlayableVowel,
  isAcceptableDictionaryWord,
  isAlphabetRun,
  isRepeatedLetterWord,
  looksLikeInitialism,
} from './wordBankCriteria'
import { getDictionaryTrie } from './trie'

describe('word bank criteria', () => {
  it('rejects repeated-letter nonsense', () => {
    expect(isRepeatedLetterWord('aaa')).toBe(true)
    expect(isRepeatedLetterWord('mmmm')).toBe(true)
    expect(isRepeatedLetterWord('cat')).toBe(false)
    expect(isAcceptableDictionaryWord('aaa')).toBe(false)
    expect(isAcceptableDictionaryWord('iii')).toBe(false)
  })

  it('rejects alphabet runs like xyz / abc', () => {
    expect(isAlphabetRun('xyz')).toBe(true)
    expect(isAlphabetRun('abc')).toBe(true)
    expect(isAlphabetRun('cba')).toBe(true)
    expect(isAlphabetRun('cat')).toBe(false)
    expect(isAcceptableDictionaryWord('xyz')).toBe(false)
    expect(isAcceptableDictionaryWord('abc')).toBe(false)
  })

  it('rejects consonant-only initialisms', () => {
    expect(looksLikeInitialism('bldg')).toBe(true)
    expect(looksLikeInitialism('blvd')).toBe(true)
    expect(looksLikeInitialism('gym')).toBe(false)
    // "afb" contains a vowel letter so the heuristic skips it; blocklist still rejects
    expect(looksLikeInitialism('afb')).toBe(false)
    expect(isAcceptableDictionaryWord('bldg')).toBe(false)
    expect(isAcceptableDictionaryWord('blvd')).toBe(false)
    expect(isAcceptableDictionaryWord('afb')).toBe(false)
  })

  it('rejects known abbreviation blocklist entries', () => {
    for (const junk of ['usa', 'fbi', 'ibm', 'html', 'www', 'pdf']) {
      expect(isAcceptableDictionaryWord(junk)).toBe(false)
    }
  })

  it('keeps real playable words including y-vowel words', () => {
    expect(hasPlayableVowel('cat')).toBe(true)
    expect(hasPlayableVowel('gym')).toBe(true)
    expect(hasPlayableVowel('myth')).toBe(true)
    for (const good of ['cat', 'dogs', 'care', 'tone', 'gym', 'myth', 'lynx']) {
      expect(isAcceptableDictionaryWord(good)).toBe(true)
    }
  })

  it('filters a mixed list down to acceptable words only', () => {
    const filtered = filterDictionaryWords([
      'cat',
      'xyz',
      'bldg',
      'care',
      'aaa',
      'USA',
      'gym',
    ])
    expect(filtered).toEqual(['cat', 'care', 'gym'])
  })

  it('playable DICTIONARY excludes known junk present in the raw dump', () => {
    const junk = ['aaa', 'xyz', 'afb', 'ibm', 'usa', 'fbi', 'bldg', 'blvd']
    for (const w of junk) {
      expect(RAW_DICTIONARY.includes(w)).toBe(true)
      expect(DICTIONARY.includes(w)).toBe(false)
      expect(getDictionaryTrie().has(w)).toBe(false)
    }
  })

  it('playable DICTIONARY still includes common game words', () => {
    for (const w of ['cat', 'dog', 'care', 'tone', 'cats', 'are']) {
      expect(DICTIONARY.includes(w)).toBe(true)
      expect(getDictionaryTrie().has(w)).toBe(true)
    }
  })

  it('shrinks the raw bank by applying criteria', () => {
    expect(DICTIONARY.length).toBeLessThan(RAW_DICTIONARY.length)
    expect(DICTIONARY.length).toBeGreaterThan(50_000)
  })
})
