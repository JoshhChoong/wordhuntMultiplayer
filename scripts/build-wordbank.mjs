/**
 * Builds the playable word bank from NWL2023, the NASPA Word List used for
 * North American Scrabble play.
 *
 * Generated files (do not edit by hand, rerun this script instead):
 *   src/shared/wordbank.json   { word: definition }  fetched and cached by the client
 *   src/shared/wordlist.json   [word, ...]           same keys, for the server solver
 *
 * Usage: node scripts/build-wordbank.mjs [path/to/NWL2023.txt]
 * Without a path, the source list is downloaded once into the OS temp dir.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SOURCE_URL =
  'https://raw.githubusercontent.com/scrabblewords/scrabblewords/main/words/North-American/NWL2023.txt'

/** Word Hunt plays 3-8 letter words; NWL also stops defining words past 8 letters. */
const MIN_LENGTH = 3
const MAX_LENGTH = 8

const OUT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../src/shared',
)

async function readSource() {
  const given = process.argv[2]
  if (given) return readFileSync(given, 'utf8')
  const cached = path.join(tmpdir(), 'wordhunt-wordbank', 'NWL2023.txt')
  if (!existsSync(cached)) {
    console.log(`Downloading ${SOURCE_URL}`)
    const res = await fetch(SOURCE_URL)
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`)
    mkdirSync(path.dirname(cached), { recursive: true })
    writeFileSync(cached, await res.text())
  }
  return readFileSync(cached, 'utf8')
}

/**
 * A source line is `WORD sense / sense`, where each sense is
 * `text [pos INFLECTIONS]` and the text takes one of three shapes:
 *   plain       "to exclaim in amazement"   (may embed {synonym=pos} links)
 *   inflection  "<cat=v>"                   (no text of its own, defined by its root)
 *   irregular   "< LEAD, to show the way"   (root plus that root's definition inline)
 */
function parseSense(raw, line) {
  const open = raw.indexOf('[')
  const close = raw.indexOf(']', open)
  if (open < 0 || close < 0) throw new Error(`Unparseable sense in: ${line}`)
  const text = raw.slice(0, open).trim()
  const pos = raw.slice(open + 1, close).split(' ')[0]

  const inflection = /^<([a-z]+)=([a-z]+)>$/.exec(text)
  if (inflection) {
    return { kind: 'inflection', pos, root: inflection[1], rootPos: inflection[2] }
  }
  const irregular = /^< ([A-Z]+), (.+)$/.exec(text)
  if (irregular) {
    return { kind: 'irregular', pos, root: irregular[1].toLowerCase(), text: irregular[2] }
  }
  return { kind: 'plain', pos, text }
}

function parseEntries(source) {
  const entries = new Map()
  for (const line of source.split(/\r?\n/)) {
    if (!line) continue
    const space = line.indexOf(' ')
    if (space < 0) throw new Error(`Unparseable line: ${line}`)
    const word = line.slice(0, space).toLowerCase()
    const senses = line
      .slice(space + 1)
      .split(' / ')
      .map((raw) => parseSense(raw, line))
    entries.set(word, senses)
  }
  return entries
}

/** A sense that is nothing but a synonym link, e.g. "to {aah=v}" or "{brrr=interj}". */
const BARE_SYNONYM = /^((?:to|an?|the) )?\{([A-Za-z]+)=([a-z]+)\}$/

function plainText(text) {
  return text
    .replace(/\{mdash\}/g, '—')
    .replace(/ -- /g, ' — ')
    .replace(/\{([A-Za-z]+)=[a-z]+\}/g, '$1')
}

/** Roots past 8 letters that NWL leaves undefined but a playable word is a form of. */
const UNDEFINED_ROOTS = {
  pemphigus: 'a skin disease marked by blisters',
}

function unique(items) {
  return [...new Set(items)]
}

function buildDefinitions(entries) {
  /**
   * What a sense means, as plain text. A bare synonym reads "to aah (to exclaim
   * in amazement)" at the top level; `nested` (already inside those parentheses)
   * follows the chain to the underlying meaning so they never stack.
   */
  function meaningOf(sense, visiting, nested) {
    if (sense.kind === 'inflection') {
      return meaningOfWord(sense.root, sense.rootPos, visiting, nested)
    }
    if (!sense.text) return null
    const synonym = BARE_SYNONYM.exec(sense.text)
    if (!synonym) return plainText(sense.text)

    const gloss = (synonym[1] ?? '') + synonym[2]
    const target = synonym[2].toLowerCase()
    const meaning = meaningOfWord(target, synonym[3], visiting, true)
    if (meaning) return nested ? meaning : `${gloss} (${meaning})`
    // A synonym that loops back to a word being defined adds nothing.
    const loopsBack = visiting.has(`${target}=${synonym[3]}`)
    return loopsBack ? null : gloss
  }

  /** Every meaning `word` has as part of speech `pos` (all its meanings if none match). */
  function meaningOfWord(word, pos, visiting, nested) {
    const senses = entries.get(word)
    const key = `${word}=${pos}`
    if (!senses || visiting.has(key)) return null
    visiting.add(key)
    const matching = senses.filter((s) => s.pos === pos)
    const meanings = (matching.length > 0 ? matching : senses)
      .map((s) => meaningOf(s, visiting, nested))
      .filter(Boolean)
    visiting.delete(key)
    return meanings.length > 0 ? unique(meanings).join('; ') : null
  }

  function define(word, senses) {
    // meaning -> roots it is a form of (null marks a meaning the word has in its own right)
    const rootsByMeaning = new Map()
    for (const sense of senses) {
      const meaning = meaningOf(sense, new Set([`${word}=${sense.pos}`]), false)
      if (!meaning) continue
      const root = sense.kind === 'plain' ? null : sense.root.toUpperCase()
      const roots = rootsByMeaning.get(meaning) ?? []
      rootsByMeaning.set(meaning, [...roots, root])
    }
    // Meanings that are forms of the same roots share one "form of ROOT:" label.
    // The word's own meanings go first so they never read as part of a label.
    const meaningsByLabel = new Map([['', []]])
    for (const [meaning, roots] of rootsByMeaning) {
      const label = roots.includes(null) ? '' : `form of ${unique(roots).join(', ')}: `
      meaningsByLabel.set(label, [...(meaningsByLabel.get(label) ?? []), meaning])
    }
    return [...meaningsByLabel]
      .filter(([, meanings]) => meanings.length > 0)
      .map(([label, meanings]) => label + meanings.join('; '))
      .join('; ')
  }

  const definitions = new Map()
  for (const [word, senses] of entries) {
    if (word.length < MIN_LENGTH || word.length > MAX_LENGTH) continue
    const definition = define(word, senses)
    if (!definition || /[{}<>[\]=]/.test(definition)) {
      throw new Error(`No clean definition for "${word}": ${JSON.stringify(definition)}`)
    }
    definitions.set(word, definition)
  }
  return definitions
}

const entries = parseEntries(await readSource())
for (const [root, text] of Object.entries(UNDEFINED_ROOTS)) {
  for (const sense of entries.get(root)) sense.text ||= text
}
const definitions = buildDefinitions(entries)
const words = [...definitions.keys()].sort()

// One entry per line keeps regenerated diffs readable.
const bankJson = `{\n${words
  .map((w) => `${JSON.stringify(w)}:${JSON.stringify(definitions.get(w))}`)
  .join(',\n')}\n}\n`
const listJson = `[\n${words.map((w) => JSON.stringify(w)).join(',\n')}\n]\n`

writeFileSync(path.join(OUT_DIR, 'wordbank.json'), bankJson)
writeFileSync(path.join(OUT_DIR, 'wordlist.json'), listJson)

const mb = (text) => `${(Buffer.byteLength(text) / 1024 / 1024).toFixed(2)} MB`
console.log(`${words.length} words from ${entries.size} source entries`)
console.log(`wordbank.json ${mb(bankJson)}, wordlist.json ${mb(listJson)}`)
