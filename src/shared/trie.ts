import { BRAINROT_WORD_LIST } from './brainrotWords'
import { DICTIONARY } from './dictionary'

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
}

let cachedTrie: Trie | null = null

/** Every playable word, built on first use and then shared. */
export function getDictionaryTrie(): Trie {
  if (!cachedTrie) {
    cachedTrie = new Trie()
    for (const word of DICTIONARY) cachedTrie.insert(word)
    // Runtime extras — kept out of the Scrabble build artifacts
    for (const word of BRAINROT_WORD_LIST) cachedTrie.insert(word)
  }
  return cachedTrie
}
