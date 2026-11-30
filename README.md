# Word Hunt Battle Royale

Synchronous multiplayer Battle Royale recreation of GamePigeon Word Hunt — Vite, React, TypeScript, Tailwind, Zustand, and **PartyServer** (Cloudflare Durable Objects).

> The hosted PartyKit platform (`*.partykit.dev`) shut down on **23 Oct 2026**. This project uses **PartyServer + Wrangler** on your own Cloudflare account.

## Quick start

```bash
npm install
npm run dev          # wrangler (:8787) + Vite (:5173)
```

**Desktop:** [http://localhost:5173](http://localhost:5173)

**Phones (same Wi‑Fi):** open Vite’s Network URL (e.g. `http://192.168.1.71:5173`) — not localhost.

## Deploy

### 1. Multiplayer backend (Cloudflare)

```bash
npx wrangler login
npx wrangler deploy
```

Copy the printed host, e.g. `word-hunt-br.<subdomain>.workers.dev`.

### 2. Frontend (Vercel)

In **Vercel → Settings → Environment Variables**:

`VITE_PARTYKIT_HOST=word-hunt-br.<subdomain>.workers.dev`

Then redeploy the frontend. Vercel only hosts static UI — WebSockets go to Cloudflare.

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Local client + PartyServer |
| `npm run deploy` | Deploy PartyServer Worker |
| `npm test` | Unit + integration tests |

## How it plays

1. Enter a display name → **Create Lobby** or join with a 4-letter code.
2. Host starts when 2+ players are ready (3s countdown).
3. Everyone swipes words on the same 4×4 board (Word Hunt scoring).
4. Every **30s**, lowest score is eliminated (tie-breaks apply).
5. Board refreshes every 2 waves by default.
6. Last player standing wins.

## Project layout

| Path | Role |
|------|------|
| `party/server.ts` | PartyServer room (authoritative match) |
| `wrangler.jsonc` | Cloudflare Worker / Durable Object config |
| `src/shared/*` | Types, Trie, scoring, elimination |
| `src/store/gameStore.ts` | Zustand + PartySocket |
| `src/components/*` | Home, Lobby, Board, HUD, Results |
