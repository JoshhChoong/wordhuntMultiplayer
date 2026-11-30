# Word Hunt Battle Royale

Synchronous multiplayer Battle Royale recreation of GamePigeon Word Hunt — Vite, React, TypeScript, Tailwind CSS, Zustand, and PartyKit.

## Quick start

```bash
npm install
npm run dev          # PartyKit (:1999) + Vite (:5173)
```

**Desktop:** open [http://localhost:5173](http://localhost:5173).

**Phones on the same Wi‑Fi:** open the LAN URL Vite prints (e.g. `http://192.168.1.71:5173`) — **not** `localhost`. Invite links use that same origin so WebSockets hit `<lan-ip>:1999` (PartyKit already listens on `0.0.0.0`).

**Deploy (Vercel UI + PartyKit sockets):**

```bash
npx partykit login
npx partykit deploy          # prints word-hunt-br.<you>.partykit.dev
```

In **Vercel → Project → Settings → Environment Variables** set:

`VITE_PARTYKIT_HOST=word-hunt-br.<you>.partykit.dev`

Then redeploy the frontend. Vercel only hosts the static app — WebSockets must hit PartyKit.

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
