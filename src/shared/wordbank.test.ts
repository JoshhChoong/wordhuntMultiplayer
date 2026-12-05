import { describe, expect, it } from 'vitest'
import { DICTIONARY } from './dictionary'
import { getDictionaryTrie } from './trie'
// Parsed from text: importing the JSON module would make tsc type 88k properties.
import rawBank from './wordbank.json?raw'

const bank = JSON.parse(rawBank) as Record<string, string>

describe('Scrabble word bank', () => {
  it('has a definition for exactly the playable words', () => {
    expect(Object.keys(bank)).toEqual(DICTIONARY)
    expect(DICTIONARY.length).toBeGreaterThan(80_000)
  })

  it('only holds lowercase 3-8 letter words', () => {
    expect(DICTIONARY.filter((w) => !/^[a-z]{3,8}$/.test(w))).toEqual([])
  })

  it('gives every word a readable definition', () => {
    const broken = Object.entries(bank).filter(
      ([, definition]) =>
        typeof definition !== 'string' ||
        definition.trim() === '' ||
        // leftover source markup, or a "form of ROOT" with no meaning attached
        /[{}<>[\]=]/.test(definition) ||
        /form of [A-Z, ]+(;|$)/.test(definition),
    )
    expect(broken).toEqual([])
  })

  it('defines inflected forms through their root', () => {
    expect(bank.mice).toBe('form of MOUSE: a small rodent')
    expect(bank.led).toBe('form of LEAD: to show the way to by going in advance')
    expect(bank.cats).toBe(`form of CAT: ${bank.cat}`)
  })

  it('labels each root once and lists own meanings first', () => {
    expect(bank.leks).toBe(
      'form of LEK: a monetary unit of Albania; to assemble for competitive displays during the mating season',
    )
    expect(bank.wound).toBe(
      'to inflict an injury upon; form of WIND: to pass around an object or fixed center',
    )
  })

  it('spells out bare synonyms', () => {
    expect(bank.bilk).toBe(
      'to cheat (to take money or property from by fraudulent means)',
    )
  })

  it('accepts valid Scrabble words, including vowelless ones', () => {
    const trie = getDictionaryTrie()
    for (const word of ['cat', 'dogs', 'care', 'led', 'eta', 'psi', 'brr', 'hmm', 'cwm']) {
      expect(bank[word], word).toBeTruthy()
      expect(trie.has(word), word).toBe(true)
    }
  })

  it('rejects abbreviations and non-words', () => {
    const trie = getDictionaryTrie()
    for (const junk of ['aaa', 'xyz', 'afb', 'ibm', 'usa', 'fbi', 'bldg', 'blvd', 'tipe']) {
      expect(bank[junk], junk).toBeUndefined()
      expect(trie.has(junk), junk).toBe(false)
    }
  })
})
