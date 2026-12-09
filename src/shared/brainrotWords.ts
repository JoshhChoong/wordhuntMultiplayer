/**
 * Extra slang playable at runtime. Kept separate from the Scrabble wordbank /
 * wordlist build artifacts and merged in by the trie + client word bank.
 */
export const BRAINROT_WORDS: Record<string, string> = {
  skibidi: 'skibidi dop dop dop',
  rizz: 'Charisma, charm, or ability to attract a romantic interest.',
  rizzy: 'Possessing strong charisma or smooth charm.',
  rizzler: 'A person with exceptional charisma or seduction skills.',
  mewing: 'Ur either a smart fella or a fart smella.',
  mogging: 'Outclassed.',
  mogged: 'Where were you when clavicular got frame mogged by the ASU frat leader?',
  delulu: 'B STANDS FOR BADDIEE!!!! 💅 wdym i failed...',
  solulu: 'Delulu is the solulu',
  gooning: 'obsessively fixating on repetitive stimulation.',
  gooner: 'Someone overly fixated on niche internet obsessions.',
  sus: 'Suspicious, shady, or untrustworthy.',
  bussin: 'Ts bussin no cap ong',
  yeet: 'To throw something forcefully or exclaim in excitement.',
  zesty: 'Flamboyant, overly expressive, or spirited.',
  bozo: 'A foolish or clueless person.',
  noob: 'An inexperienced newcomer at a game or skill.',
  leet: 'Elite; skilled at gaming or internet culture.',
  omegalul: 'Extreme laughter or amusement in live-stream chat.',
  poggers: 'An exclamation of excitement, hype, or an impressive play.',
  pog: 'Play of the game; awesome or exciting.',
  malding: 'Mad and balding 🫵😹',
  yapping: 'Talking endlessly about trivial or uninteresting topics.',
  yapper: 'Someone who talks non-stop without saying much.',
  unc: 'Short for uncle; used teasingly for anyone acting slightly old.',
  chuzz: "A slang blend referring to 'chopped huzz'",
  huzz: "A playful phonetic alteration of 'hoes' used in TikTok slang.",
  bruh: 'An expression of disbelief, frustration, or deadpan reaction.',
}

export const BRAINROT_WORD_LIST: string[] = Object.keys(BRAINROT_WORDS).sort()
