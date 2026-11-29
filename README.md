# Word Hunt Battle Royale

Synchronous multiplayer Battle Royale recreation of GamePigeon Word Hunt — Vite, React, TypeScript, Tailwind CSS, Zustand, and PartyKit.

## Quick start

```bash
npm install
npm run dev:party   # terminal 1 — PartyKit WebSocket server (:1999)
npm run dev:client  # terminal 2 — Vite frontend (:5173)
```

Open [http://localhost:5173](http://localhost:5173). Create a lobby, copy the invite link (`?room=CODE`), and join from another tab/browser.

Optional: copy `.env.example` to `.env` and set `VITE_PARTYKIT_HOST`.

```bash
npm test            # unit + live PartyKit tests
npm run test:mobile # iPhone SE viewport / touch smoke (needs both servers)
```


## How it plays

1. Enter a display name → **Create Lobby** or join with a 4-letter code.
2. Host starts when 2+ players are ready (3s countdown).
3. Everyone swipes words on the same 4×4 board. Valid words score like Word Hunt (3→100, 4→400, 5→800, 6+→1400+400×(len−6)).
4. Every **30s**, the lowest-scoring active player is eliminated (tie-break: fewest words → shortest longest word → most recent score timestamp).
5. Board refreshes every 2 waves by default (host-configurable in lobby).
6. Last player standing wins — full leaderboard + missed-words solver recap.

## Project layout

| Path | Role |
|------|------|
| `party/server.ts` | Authoritative room: lobby, validation, 30s elimination |
| `src/shared/trie.ts` | Trie, DFS solver, Boggle board generator |
| `src/shared/types.ts` | WebSocket messages & room state |
| `src/shared/scoring.ts` | Word Hunt point table |
| `src/store/gameStore.ts` | Zustand + PartySocket |
| `src/components/*` | Home, Lobby, Board, HUD, Results |
