/**
 * Extra slang playable at runtime. Kept separate from the Scrabble wordbank /
 * wordlist build artifacts and merged in by the trie + client word bank.
 */
export const BRAINROT_WORDS: Record<string, string> = {
  mewing: 'Ur either a smart fella or a fart smella.',
  mogged:
    'Where were you when clavicular got frame mogged by the ASU frat leader?',
  delulu: 'B STANDS FOR BADDIEE!!!! 💅💅',
  sus: 'Suspicious, shady, or untrustworthy.',
  bussin: 'Ts bussin no cap ong',
  bozo: 'A foolish or clueless person.',
  malding: 'Mad and balding 🫵😹',
  yapping: 'Talking unceasingly',
  unc: 'An old person',
  bruh: 'An expression of disbelief, frustration, or deadpan reaction.',
}

export const BRAINROT_WORD_LIST: string[] = Object.keys(BRAINROT_WORDS).sort()
