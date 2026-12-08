import { describe, expect, it } from 'vitest'
import { MatchEngine } from './matchEngine'
import type { TileCoord } from './types'

/** Board with CAT / CATS / CAR / CARE / TON along easy paths */
const BOARD: string[][] = [
  ['C', 'A', 'T', 'S'],
  ['A', 'R', 'E', 'X'],
  ['T', 'O', 'N', 'Y'],
  ['S', 'X', 'Y', 'Z'],
]

const DICT = new Set([
  'cat',
  'cats',
  'car',
  'care',
  'ton',
  'tony',
  'are',
  'art',
  'dog',
])

const PATHS: Record<string, TileCoord[]> = {
  cat: [
    [0, 0],
    [0, 1],
    [0, 2],
  ],
  cats: [
    [0, 0],
    [0, 1],
    [0, 2],
    [0, 3],
  ],
  car: [
    [0, 0],
    [0, 1],
    [1, 1],
  ],
  care: [
    [0, 0],
    [0, 1],
    [1, 1],
    [1, 2],
  ],
  ton: [
    [2, 0],
    [2, 1],
    [2, 2],
  ],
  tony: [
    [2, 0],
    [2, 1],
    [2, 2],
    [2, 3],
  ],
  are: [
    [0, 1],
    [1, 1],
    [1, 2],
  ],
}

function twoPlayerMatch() {
  const engine = new MatchEngine('ABCD', (w) => DICT.has(w))
  expect(engine.join('p1', 'Alice')).toBeNull()
  expect(engine.join('p2', 'Bob')).toBeNull()
  expect(engine.state.hostId).toBe('p1')
  expect(
    engine.start('p1', BOARD, ['cat', 'cats', 'car', 'care', 'ton', 'tony', 'zzzmissed']),
  ).toBeNull()
  return engine
}

describe('MatchEngine lobby rules', () => {
  it('caps lobby at 5 players', () => {
    const engine = new MatchEngine('FULL')
    expect(engine.join('p1', 'A')).toBeNull()
    expect(engine.join('p2', 'B')).toBeNull()
    expect(engine.join('p3', 'C')).toBeNull()
    expect(engine.join('p4', 'D')).toBeNull()
    expect(engine.join('p5', 'E')).toBeNull()
    expect(engine.join('p6', 'F')).toMatch(/full/i)
    expect(engine.state.players).toHaveLength(5)
  })

  it('rejects empty names and solo starts', () => {
    const engine = new MatchEngine('ROOM')
    expect(engine.join('p1', '   ')).toBe('Name required')
    engine.join('p1', 'Solo')
    expect(engine.start('p1', BOARD)).toBe('Need at least 2 players')
  })

  it('starts only when every connected player is ready', () => {
    const engine = new MatchEngine('ROOM', (w) => DICT.has(w))
    engine.join('p1', 'Alice')
    engine.join('p2', 'Bob')
    expect(engine.setReady('p2', true)).toBeNull()
    expect(engine.state.phase).toBe('lobby')
    expect(engine.state.readyPlayerIds).toEqual(['p2'])
    expect(engine.setReady('p1', true)).toBe('start')
    expect(engine.state.phase).toBe('countdown')
  })

  it('allows late join as spectator after match starts', () => {
    const engine = twoPlayerMatch()
    expect(engine.join('p3', 'Carol')).toBeNull()
    const carol = engine.state.players.find((p) => p.id === 'p3')
    expect(carol?.status).toBe('eliminated')
    expect(engine.submit('p3', 'cat', PATHS.cat)).toMatchObject({
      ok: false,
      reason: 'Spectator',
    })
  })
})

describe('word submission', () => {
  it('awards Word Hunt points for a valid swipe', () => {
    const engine = twoPlayerMatch()
    const result = engine.submit('p1', 'CAT', PATHS.cat)
    expect(result).toEqual({ ok: true, word: 'cat', points: 100 })
    expect(engine.state.players.find((p) => p.id === 'p1')?.score).toBe(100)
  })

  it('rejects duplicates for the same player', () => {
    const engine = twoPlayerMatch()
    expect(engine.submit('p1', 'cat', PATHS.cat).ok).toBe(true)
    const again = engine.submit('p1', 'cat', PATHS.cat)
    expect(again).toMatchObject({ ok: false, reason: 'Already found' })
  })

  it('allows the same word for different players', () => {
    const engine = twoPlayerMatch()
    expect(engine.submit('p1', 'cat', PATHS.cat).ok).toBe(true)
    expect(engine.submit('p2', 'cat', PATHS.cat).ok).toBe(true)
  })

  it('rejects invalid path, non-words, and short words', () => {
    const engine = twoPlayerMatch()
    expect(
      engine.submit('p1', 'cat', [
        [0, 0],
        [3, 3],
        [0, 2],
      ]),
    ).toMatchObject({ ok: false, reason: 'Invalid path' })
    expect(engine.submit('p1', 'zzz', PATHS.cat)).toMatchObject({
      ok: false,
      reason: 'Invalid path', // path spells cat, not zzz — still invalid path first
    })
    // valid path but not in dict
    expect(
      engine.submit('p1', 'cae', [
        [0, 0],
        [0, 1],
        [1, 2],
      ]),
    ).toMatchObject({ ok: false, reason: 'Not a word' })
    expect(
      engine.submit('p1', 'ca', [
        [0, 0],
        [0, 1],
      ]),
    ).toMatchObject({ ok: false, reason: 'Too short' })
  })

  it('blocks spectators from scoring', () => {
    const engine = twoPlayerMatch()
    engine.state.players.find((p) => p.id === 'p2')!.status = 'eliminated'
    expect(engine.submit('p2', 'cat', PATHS.cat)).toMatchObject({
      ok: false,
      reason: 'Spectator',
    })
  })
})

describe('elimination → victory workflow', () => {
  it('can run a full match to a single winner', () => {
    const engine = new MatchEngine('WIN1', (w) => DICT.has(w))
    engine.join('a', 'Ace')
    engine.join('b', 'Bea')
    engine.join('c', 'Cal')
    engine.start('a', BOARD, ['cat', 'care', 'missedword'])

    // Ace piles up score; Bea mid; Cal stays at 0
    engine.submit('a', 'care', PATHS.care) // 400
    engine.submit('a', 'cats', PATHS.cats) // +400 = 800
    engine.submit('b', 'cat', PATHS.cat) // 100

    const v1 = engine.eliminate()
    expect(v1?.id).toBe('c') // lowest score 0
    expect(engine.state.phase).toBe('playing')
    expect(engine.activePlayers()).toHaveLength(2)

    const v2 = engine.eliminate()
    expect(v2?.id).toBe('b')
    expect(engine.state.phase).toBe('finished')
    expect(engine.state.winnerId).toBe('a')
    expect(engine.state.missedWordsRecap).toContain('missedword')
  })

  it('resolves score-tie via word count then longest word then timestamp', () => {
    const engine = twoPlayerMatch()
    const p1 = engine.state.players.find((p) => p.id === 'p1')!
    const p2 = engine.state.players.find((p) => p.id === 'p2')!

    // Force identical scores & word counts, differ on timestamp
    p1.score = 400
    p2.score = 400
    p1.wordsFound = ['care']
    p2.wordsFound = ['cats']
    p1.longestWord = 'care'
    p2.longestWord = 'cats'
    p1.lastScoreAt = 100
    p2.lastScoreAt = 999

    const victim = engine.eliminate()
    expect(victim?.id).toBe('p2') // later timestamp
    expect(engine.state.winnerId).toBe('p1')
    expect(engine.state.phase).toBe('finished')
  })

  it('ends immediately when a disconnect leaves one player', () => {
    const engine = twoPlayerMatch()
    engine.submit('p1', 'cat', PATHS.cat)
    engine.disconnect('p2')
    expect(engine.state.phase).toBe('finished')
    expect(engine.state.winnerId).toBe('p1')
  })

  it('host can kick a lobby member', () => {
    const engine = new MatchEngine('KICK')
    engine.join('p1', 'Alice')
    engine.join('p2', 'Bob')
    engine.join('p3', 'Cara')
    expect(engine.kick('p1', 'p2')).toBeNull()
    expect(engine.state.players.map((p) => p.id)).toEqual(['p1', 'p3'])
    expect(engine.state.hostId).toBe('p1')
  })

  it('rejects kick from non-host', () => {
    const engine = new MatchEngine('KICK')
    engine.join('p1', 'Alice')
    engine.join('p2', 'Bob')
    expect(engine.kick('p2', 'p1')).toBe('Only host can kick')
    expect(engine.state.players).toHaveLength(2)
  })

  it('rejects kicking yourself', () => {
    const engine = new MatchEngine('KICK')
    engine.join('p1', 'Alice')
    engine.join('p2', 'Bob')
    expect(engine.kick('p1', 'p1')).toBe('Cannot kick yourself')
    expect(engine.state.players).toHaveLength(2)
  })

  it('rejects kick outside lobby', () => {
    const engine = twoPlayerMatch()
    expect(engine.kick('p1', 'p2')).toBe('Can only kick in lobby')
    expect(engine.state.players).toHaveLength(2)
  })

  it('rejects kick for unknown player', () => {
    const engine = new MatchEngine('KICK')
    engine.join('p1', 'Alice')
    engine.join('p2', 'Bob')
    expect(engine.kick('p1', 'nope')).toBe('Player not found')
  })

  it('promotes new host when lobby host leaves', () => {
    const engine = new MatchEngine('HOST')
    engine.join('p1', 'Alice')
    engine.join('p2', 'Bob')
    engine.disconnect('p1')
    expect(engine.state.hostId).toBe('p2')
    expect(engine.state.players).toHaveLength(1)
  })

  it('clears hostId when the last lobby player leaves', () => {
    const engine = new MatchEngine('SOLO')
    engine.join('p1', 'Alice')
    engine.disconnect('p1')
    expect(engine.state.hostId).toBe('')
    expect(engine.state.players).toHaveLength(0)
  })

  it('promotes host when host disconnects mid-match', () => {
    const engine = twoPlayerMatch()
    expect(engine.state.hostId).toBe('p1')
    engine.disconnect('p1')
    expect(engine.state.hostId).toBe('p2')
  })

  it('play again is a consensus vote and starts when everyone is ready', () => {
    const engine = twoPlayerMatch()
    engine.submit('p1', 'cats', PATHS.cats)
    engine.eliminate()
    expect(engine.state.phase).toBe('finished')

    expect(engine.playAgain('p2')).toBeNull()
    expect(engine.state.phase).toBe('finished')
    expect(engine.state.readyPlayerIds).toEqual(['p2'])
    expect(engine.state.lobbyPlayerIds).toEqual(['p2'])

    expect(engine.playAgain('p1')).toBe('start')
    expect(engine.state.phase).toBe('countdown')
    expect(engine.state.players.every((p) => p.score === 0)).toBe(true)
    expect(engine.state.winnerId).toBeNull()
    expect(engine.state.board).toBeNull()
  })

  it('any player can return to lobby alone from results', () => {
    const engine = twoPlayerMatch()
    engine.eliminate()
    expect(engine.state.phase).toBe('finished')

    expect(engine.returnToLobby('p2')).toBeNull()
    expect(engine.state.phase).toBe('finished')
    expect(engine.state.lobbyPlayerIds).toEqual(['p2'])
    expect(engine.state.readyPlayerIds).toEqual([])

    expect(engine.returnToLobby('p1')).toBeNull()
    expect(engine.state.phase).toBe('lobby')
    expect(engine.state.lobbyPlayerIds).toEqual([])
    expect(engine.state.players.every((p) => p.score === 0)).toBe(true)
  })

  it('deals a new board after every elimination', () => {
    const engine = new MatchEngine('BRD', (w) => DICT.has(w))
    engine.join('p1', 'A')
    engine.join('p2', 'B')
    engine.join('p3', 'C')
    engine.join('p4', 'D')
    engine.start('p1', BOARD, ['cat'])

    const board2: string[][] = [
      ['D', 'O', 'G', 'S'],
      ['A', 'B', 'C', 'D'],
      ['E', 'F', 'G', 'H'],
      ['I', 'J', 'K', 'L'],
    ]

    engine.state.players[0].score = 400
    engine.state.players[1].score = 300
    engine.state.players[2].score = 200
    engine.state.players[3].score = 100

    engine.eliminate({ board: board2, words: ['dog'] })
    expect(engine.state.wave).toBe(2)
    expect(engine.state.phase).toBe('playing')
    expect(engine.state.board).toEqual(board2)
    expect(engine.activePlayers()).toHaveLength(3)

    const board3: string[][] = [
      ['C', 'A', 'R', 'E'],
      ['A', 'B', 'C', 'D'],
      ['E', 'F', 'G', 'H'],
      ['I', 'J', 'K', 'L'],
    ]
    const active = engine.activePlayers()
    active.forEach((p, i) => {
      p.score = (i + 1) * 100
    })
    engine.eliminate({ board: board3, words: ['care'] })
    expect(engine.state.wave).toBe(3)
    expect(engine.state.phase).toBe('playing')
    expect(engine.state.board).toEqual(board3)
    expect(engine.activePlayers()).toHaveLength(2)
  })

  it('archives round history with board and words found', () => {
    const engine = new MatchEngine('HIST', (w) => DICT.has(w))
    engine.join('p1', 'Alice')
    engine.join('p2', 'Bob')
    engine.join('p3', 'Cara')
    engine.join('p4', 'Dan')
    engine.start('p1', BOARD, ['cat', 'care', 'ton'])

    engine.submit('p1', 'cat', PATHS.cat)
    engine.submit('p2', 'care', PATHS.care)

    engine.state.players[0].score = 400
    engine.state.players[1].score = 300
    engine.state.players[2].score = 200
    engine.state.players[3].score = 100

    const board2: string[][] = [
      ['D', 'O', 'G', 'S'],
      ['A', 'B', 'C', 'D'],
      ['E', 'F', 'G', 'H'],
      ['I', 'J', 'K', 'L'],
    ]
    engine.eliminate({ board: board2, words: ['dog'] })

    expect(engine.state.roundHistory).toHaveLength(1)
    expect(engine.state.roundHistory[0].wave).toBe(1)
    expect(engine.state.roundHistory[0].board).toEqual(BOARD)
    expect(engine.state.roundHistory[0].eliminatedPlayerId).toBe('p4')
    expect(
      engine.state.roundHistory[0].playerWords.find((p) => p.playerId === 'p1')
        ?.words,
    ).toEqual(['cat'])
    expect(engine.state.roundHistory[0].missedWords).toContain('ton')

    // Finish the match to archive the final board too
    const alive = engine.activePlayers()
    alive.forEach((p, i) => {
      p.score = (3 - i) * 100
    })
    engine.eliminate()
    engine.eliminate()
    expect(engine.state.phase).toBe('finished')
    expect(engine.state.roundHistory.length).toBeGreaterThanOrEqual(2)
    expect(engine.state.roundHistory.at(-1)?.board).toBeTruthy()
    expect(engine.state.roundHistory.at(-1)?.eliminatedPlayerId).toBeTruthy()
  })

  it('keeps per-board words separate across three players', () => {
    const engine = new MatchEngine('SEP', (w) => DICT.has(w))
    engine.join('p1', 'Alice')
    engine.join('p2', 'Bob')
    engine.join('p3', 'Cara')
    engine.start('p1', BOARD, ['cat', 'care', 'ton'])

    engine.submit('p1', 'cat', PATHS.cat)
    engine.submit('p2', 'care', PATHS.care)

    engine.state.players[0].score = 300
    engine.state.players[1].score = 200
    engine.state.players[2].score = 100

    const board2: string[][] = [
      ['D', 'O', 'G', 'S'],
      ['A', 'B', 'C', 'D'],
      ['E', 'F', 'G', 'H'],
      ['I', 'J', 'K', 'L'],
    ]
    engine.eliminate({ board: board2, words: ['dog'] })
    engine.submit('p1', 'dog', [
      [0, 0],
      [0, 1],
      [0, 2],
    ])

    engine.state.players[0].score = 400
    engine.state.players[1].score = 200
    engine.eliminate()

    expect(engine.state.phase).toBe('finished')
    expect(engine.state.roundHistory).toHaveLength(2)

    const wave1 = engine.state.roundHistory[0]
    expect(wave1.playerWords.find((p) => p.playerId === 'p1')?.words).toEqual([
      'cat',
    ])
    expect(wave1.playerWords.find((p) => p.playerId === 'p2')?.words).toEqual([
      'care',
    ])
    expect(wave1.eliminatedPlayerId).toBe('p3')

    const wave2 = engine.state.roundHistory[1]
    expect(wave2.playerWords.find((p) => p.playerId === 'p1')?.words).toEqual([
      'dog',
    ])
    expect(wave2.playerWords.find((p) => p.playerId === 'p2')?.words).toEqual([])
    expect(wave2.eliminatedPlayerId).toBe('p2')
  })
})


describe('edge cases', () => {
  it('trims and caps display names at 16 chars', () => {
    const engine = new MatchEngine('NM')
    engine.join('p1', '  SuperLongDisplayNameXYZ  ')
    expect(engine.state.players[0].name).toBe('SuperLongDisplay')
    expect(engine.state.players[0].name).toHaveLength(16)
  })

  it('updates longestWord only when a longer word is found', () => {
    const engine = twoPlayerMatch()
    engine.submit('p1', 'cat', PATHS.cat)
    expect(engine.state.players[0].longestWord).toBe('cat')
    engine.submit('p1', 'care', PATHS.care)
    expect(engine.state.players[0].longestWord).toBe('care')
    engine.submit('p1', 'car', PATHS.car)
    expect(engine.state.players[0].longestWord).toBe('care')
  })

  it('awards victory to the remaining player on disconnect', () => {
    const engine = twoPlayerMatch()
    engine.disconnect('p1')
    expect(engine.state.phase).toBe('finished')
    expect(engine.state.winnerId).toBe('p2')
  })
})

