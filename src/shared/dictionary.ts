import words from './dictionary.json'
import { filterDictionaryWords } from './wordBankCriteria'

/** Raw dump (may include abbreviations / junk) — prefer DICTIONARY for gameplay. */
export const RAW_DICTIONARY: string[] = words

/** Playable word bank after intensive criteria filtering. */
export const DICTIONARY: string[] = filterDictionaryWords(RAW_DICTIONARY)
