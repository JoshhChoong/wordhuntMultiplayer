/**
 * Stricter acceptance rules for the playable word bank.
 * Applied when building the dictionary trie / regenerating dictionary.json.
 */

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u', 'y'])

/** Common initialisms / abbreviations that appear in raw word dumps but aren't playable English. */
const ABBREVIATION_BLOCKLIST = new Set([
  'aaa',
  'abc',
  'afb',
  'afc',
  'afd',
  'aka',
  'amd',
  'api',
  'apr',
  'ascii',
  'atm',
  'bbc',
  'bbl',
  'bbls',
  'bcd',
  'bcf',
  'bdrm',
  'bkg',
  'bkgd',
  'bkpr',
  'bkpt',
  'bld',
  'bldg',
  'bldr',
  'blk',
  'blvd',
  'bps',
  'btu',
  'btus',
  'cbs',
  'cctv',
  'cdn',
  'ceo',
  'cfa',
  'cfo',
  'cia',
  'cnn',
  'cpl',
  'cpu',
  'csi',
  'css',
  'csv',
  'cto',
  'diy',
  'dna',
  'dns',
  'dvd',
  'epa',
  'esa',
  'est',
  'eta',
  'faq',
  'fbi',
  'fda',
  'ftp',
  'gdp',
  'gif',
  'gps',
  'gpu',
  'hdd',
  'hdmi',
  'hdqrs',
  'html',
  'http',
  'https',
  'ibm',
  'icu',
  'ide',
  'iii',
  'irs',
  'iso',
  'isp',
  'jpg',
  'json',
  'lan',
  'lcd',
  'led',
  'llc',
  'lol',
  'mba',
  'mlb',
  'mmmm',
  'mpeg',
  'msg',
  'mssg',
  'nba',
  'nbc',
  'ncaa',
  'nfl',
  'nhl',
  'nih',
  'nsa',
  'omg',
  'pdf',
  'php',
  'pkg',
  'png',
  'pps',
  'ppt',
  'psa',
  'psi',
  'qrs',
  'rgb',
  'rna',
  'rss',
  'sdk',
  'sms',
  'sql',
  'ssd',
  'ssl',
  'sss',
  'stu',
  'svg',
  'tcp',
  'tls',
  'tmp',
  'ttl',
  'tv',
  'uhf',
  'uid',
  'url',
  'usa',
  'usb',
  'usd',
  'ussr',
  'utc',
  'utf',
  'vhs',
  'vip',
  'vpn',
  'wan',
  'www',
  'xhtml',
  'xls',
  'xml',
  'xxx',
  'xyz',
  'yml',
  'yyyy',
])

/** True if every letter is the same (aaa, mmmm). */
export function isRepeatedLetterWord(word: string): boolean {
  if (word.length < 2) return false
  const first = word[0]
  for (let i = 1; i < word.length; i++) {
    if (word[i] !== first) return false
  }
  return true
}

/** True if letters form a consecutive alphabet run (abc, xyz) or reverse (cba, zyx). */
export function isAlphabetRun(word: string): boolean {
  if (word.length < 3) return false
  let forward = true
  let backward = true
  for (let i = 1; i < word.length; i++) {
    const delta = word.charCodeAt(i) - word.charCodeAt(i - 1)
    if (delta !== 1) forward = false
    if (delta !== -1) backward = false
    if (!forward && !backward) return false
  }
  return forward || backward
}

/** At least one vowel including y (gym, myth, lynx stay; bldg / xyz go). */
export function hasPlayableVowel(word: string): boolean {
  for (const ch of word) {
    if (VOWELS.has(ch)) return true
  }
  return false
}

/**
 * Reject consonant-heavy initialism shapes: length ≤4 with zero aeiou
 * (y alone is allowed so gym/myth/lynx survive).
 */
export function looksLikeInitialism(word: string): boolean {
  if (word.length > 4) return false
  const hasAeiou = /[aeiou]/.test(word)
  if (hasAeiou) return false
  // only y as "vowel" and the rest consonants — OK for gym; reject if no y either
  return !word.includes('y')
}

/**
 * Intensive playable-word gate used for the Word Hunt dictionary.
 * Input should already be lowercase a–z; returns false for junk / abbrevs.
 */
export function isAcceptableDictionaryWord(raw: string): boolean {
  const word = raw.toLowerCase().replace(/[^a-z]/g, '')
  if (word !== raw.toLowerCase()) return false
  if (word.length < 3 || word.length > 8) return false
  if (!/^[a-z]+$/.test(word)) return false
  if (!hasPlayableVowel(word)) return false
  if (isRepeatedLetterWord(word)) return false
  if (/(.)\1{2,}/.test(word)) return false // aaa inside longer strings
  if (isAlphabetRun(word)) return false
  if (looksLikeInitialism(word)) return false
  if (ABBREVIATION_BLOCKLIST.has(word)) return false
  return true
}

/** Filter a raw word list down to the playable bank. */
export function filterDictionaryWords(words: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of words) {
    const word = raw.toLowerCase().replace(/[^a-z]/g, '')
    if (!word || seen.has(word)) continue
    if (!isAcceptableDictionaryWord(word)) continue
    seen.add(word)
    out.push(word)
  }
  return out
}
