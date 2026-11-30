# Monopoli Nusantara — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **Monopoli Nusantara**, an Indonesian-themed 3D mobile Monopoly game (ATM of Marmalade Game Studio) with full classic rules, Quick Mode, House Rules, 3-level AI, Pass & Play, real-time Online Multiplayer, and Capacitor Android/iOS packaging.

**Architecture:** npm workspaces monorepo with three packages: `packages/shared` (pure TypeScript deterministic Monopoly engine, 40 Nusantara tiles, 32 cards, 3-level AI — zero DOM/3D deps), `apps/server` (Node.js + Express + Socket.IO authoritative multiplayer server consuming `packages/shared`), and `apps/mobile` (Vite + React + Three.js/R3F 3D board & diorama + Zustand + Tailwind + Capacitor). Offline modes run `packages/shared` locally with `localStorage` auto-save; Online mode sends `GameAction` intents to `apps/server` and animates returned `GameEvent[]`.

**Tech Stack:** TypeScript 5, Node.js 24, Vitest, Express, Socket.IO, Vite 6, React 19, Three.js, `@react-three/fiber`, `@react-three/drei`, Zustand, Tailwind CSS 4, Capacitor 7.

**Spec:** `C:\Users\Admin\.gemini\antigravity\brain\28934fbb-f800-4e15-ae6f-e0c504987d81\monopoli-nusantara-design.md`

## Global Constraints

- Workspace root: `C:\Users\Admin\.gemini\antigravity\scratch\monopoli-nusantara` (npm workspaces).
- Environment: Windows + Node.js v24 + npm 12 (no Unity/Flutter/Android SDK/Xcode installed locally).
- 100% original Indonesian theme & copy (no Hasbro/Marmalade trademarks, names, or assets).
- Currency: Indonesian Rupiah (`Rp`) with `1 classic unit = Rp 10.000` (starting cash `15_000_000`, pass MULAI `2_000_000`, jail fine `500_000`).
- Online mode MUST be server-authoritative via `packages/shared`.
- 3D scene MUST target mobile performance (<30k triangles, stylized low-poly procedural geometry) with drop-in `.glb` model support for tokens.
- Mobile UI MUST support both Landscape (optimal Marmalade-style) and Portrait responsive layouts with touch-friendly controls.

## Review Focus

1. **Even-building & bank stock exhaustion:** Attempting to build a 2nd house on one color tile while a sibling tile has 0 houses, or building when bank has 0 houses left (32 max) or 0 hotels left (12 max), must be rejected cleanly with a clear error message — never corrupting tile house counts. (Pinned in Task 2.)
2. **Double-roll jail & 3rd-double trap:** Rolling 3 consecutive doubles must immediately send the player to Jail without collecting MULAI or executing the 3rd landing tile; rolling doubles to exit Jail must move the player and NOT grant an extra roll. (Pinned in Task 2.)
3. **Quick Mode zero-turn-0-monopoly & net-worth tie-breaking:** Dealing 3 random free properties per player in Quick Mode must never award a complete color set on turn 0, and 1st-bankruptcy net-worth calculation must value mortgaged properties at 50% and buildings at 50%. (Pinned in Task 2.)
4. **Concurrent / stale online actions & turn-timer expiry:** Submitting an action out of turn, bidding below `currentBid + 100_000`, or letting a 45s turn / 30s trade / 15s auction timer expire must safely auto-resolve without wedging the room state. (Pinned in Task 4.)
5. **AI full-game liveness (no infinite loops):** A 4-AI match (including trades, debt liquidation, jail, and auctions) must never deadlock or emit an invalid action loop. (Pinned in Task 3.)

---

## File Structure

- `package.json`, `tsconfig.base.json`, `.gitignore` — monorepo root
- `packages/shared/`
  - `src/types.ts` — all shared state, action, event, room, and config types
  - `src/board.ts` — 40 Nusantara tiles, 8 tokens, `formatRupiah()`
  - `src/cards.ts` — 16 Dana Umum + 16 Kesempatan Nusantara cards
  - `src/rng.ts` — deterministic seedable PRNG (`nextInt`, `shuffle`)
  - `src/engine.ts` — `createInitialGameState`, `applyAction`, `calculateNetWorth`, `getLegalActions`
  - `src/ai.ts` — `decideAIAction` (3 difficulty levels)
  - `src/__tests__/board.test.ts`, `engine.test.ts`, `ai.test.ts`
- `apps/server/`
  - `src/roomManager.ts` — Private Room, Quick Match queues, host migration, timers, reconnect, AI runner
  - `src/socketHandlers.ts` — Socket.IO event bindings & chat/emotes
  - `src/index.ts` — Express + Socket.IO entrypoint
  - `Dockerfile` — container deploy config
  - `src/__tests__/roomManager.test.ts`
- `apps/mobile/`
  - `capacitor.config.ts` — Capacitor Android/iOS packaging config
  - `src/audio/sfx.ts` — Web Audio procedural SFX & toggleable BGM
  - `src/store/gameStore.ts` — Zustand store (local engine + `localStorage` save/resume + Socket.IO online bridge)
  - `src/scene/Board3D.tsx`, `NusantaraDiorama.tsx`, `Tokens3D.tsx`, `Dice3D.tsx`, `CameraRig.tsx`, `GameScene.tsx`
  - `src/components/HomeScreen.tsx`, `LobbyScreen.tsx`, `GameHUD.tsx`, `PropertyCardModal.tsx`, `AuctionModal.tsx`, `ManagePropertiesModal.tsx`, `TradeModal.tsx`, `DebtModal.tsx`, `CardModal.tsx`, `GameOverModal.tsx`, `ChatDrawer.tsx`
  - `src/App.tsx`, `src/main.tsx`, `src/index.css`
- `docs/BUILD-AND-DEPLOY.md` — local run, Capacitor APK/AAB build, and server deployment guide

---

### Task 1: Monorepo Setup, Shared Types, & Nusantara Board/Card Data

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `.gitignore`
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/vitest.config.ts`
- Create: `packages/shared/src/types.ts`
- Create: `packages/shared/src/board.ts`
- Create: `packages/shared/src/cards.ts`
- Create: `packages/shared/src/index.ts`
- Test: `packages/shared/src/__tests__/board.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - Types in `types.ts`: `ColorGroup`, `TileType`, `TileDef`, `TokenId`, `TokenDef`, `CardDeck`, `CardEffect`, `CardDef`, `GameMode`, `AIDifficulty`, `HouseRules`, `TurnPhase`, `PropertyState`, `PlayerState`, `AuctionState`, `TradeOffer`, `DebtState`, `GameState`, `GameAction`, `GameEvent`, `ActionResult`, `ChatMessage`, `RoomSummary`, `RoomPlayer`, `RoomState`
  - Constants & helpers in `board.ts`: `BOARD_TILES: readonly TileDef[]` (length 40), `COLOR_GROUP_TILES: Record<ColorGroup, number[]>`, `TOKEN_DEFS: readonly TokenDef[]` (length 8), `STARTING_CASH = 15_000_000`, `PASS_START_BONUS = 2_000_000`, `JAIL_FINE = 500_000`, `MAX_BANK_HOUSES = 32`, `MAX_BANK_HOTELS = 12`, `formatRupiah(amount: number, compact?: boolean): string`
  - Constants in `cards.ts`: `DANA_UMUM_CARDS: readonly CardDef[]` (length 16), `KESEMPATAN_CARDS: readonly CardDef[]` (length 16)

- [ ] **Step 1: Initialize monorepo root & `packages/shared` config files**
  Create root `package.json` with workspaces `["packages/*", "apps/*"]`, scripts `test`, `build`, `dev:server`, `dev:mobile`, `tsconfig.base.json`, `.gitignore`, and `packages/shared` (`vitest`, `typescript`). Run `npm install`.

- [ ] **Step 2: Write failing tests in `packages/shared/src/__tests__/board.test.ts`**
  Assert:
  - `BOARD_TILES.length === 40` with sequential `index` `0..39`
  - Exact spec names & prices: index 0 `MULAI`, 1 `Medan` (`600_000`), 5 `Stasiun Gambir` (`2_000_000`), 10 `Penjara / Cuma Lewat`, 12 `PLN (Listrik)` (`1_500_000`), 20 `Parkir Bebas`, 25 `Bandara Soekarno-Hatta`, 28 `PDAM (Air Bersih)`, 30 `Masuk Penjara`, 35 `Stasiun Whoosh`, 39 `SCBD Jakarta` (`4_000_000`)
  - `TOKEN_DEFS.length === 8` (`bajaj`, `komodo`, `pinisi`, `garuda`, `monas`, `wayang`, `angklung`, `becak`)
  - `DANA_UMUM_CARDS.length === 16` and `KESEMPATAN_CARDS.length === 16` (each deck includes 1 `FREE_JAIL` card)
  - `formatRupiah(15_000_000, true) === 'Rp 15 jt'`, `formatRupiah(1_400_000, true) === 'Rp 1,4 jt'`, `formatRupiah(600_000, true) === 'Rp 600 rb'`

- [ ] **Step 3: Run tests to verify failure**
  Run: `npm test -w packages/shared`
  Expected: FAIL (modules not found).

- [ ] **Step 4: Implement `types.ts`, `board.ts`, `cards.ts`, `index.ts`**
  Populate all 40 tiles with classic-ratio Rupiah rents (`* 10_000`), 8 color groups, 8 Indonesian tokens, and 32 Indonesian cards.

- [ ] **Step 5: Run tests to verify pass**
  Run: `npm test -w packages/shared`
  Expected: PASS (all assertions green).

---

### Task 2: Deterministic Monopoly Rules Engine (`packages/shared`)

**Files:**
- Create: `packages/shared/src/rng.ts`
- Create: `packages/shared/src/engine.ts`
- Modify: `packages/shared/src/index.ts`
- Test: `packages/shared/src/__tests__/engine.test.ts`

**Interfaces:**
- Consumes: Task 1 exports (`types.ts`, `board.ts`, `cards.ts`)
- Produces:
  - `createInitialGameState(config: CreateGameConfig): GameState`
  - `applyAction(state: GameState, action: GameAction): ActionResult` (`{ state: GameState; events: GameEvent[]; error?: string }`)
  - `calculateNetWorth(state: GameState, playerId: string): number`
  - `getEffectiveRent(state: GameState, tileIndex: number, diceTotal: number): number`
  - `canBuildHouse(state: GameState, playerId: string, tileIndex: number): { ok: boolean; reason?: string }`
  - `canSellHouse(state: GameState, playerId: string, tileIndex: number): { ok: boolean; reason?: string }`

- [ ] **Step 1: Write failing tests in `packages/shared/src/__tests__/engine.test.ts`**
  Cover:
  - Classic setup (`15_000_000` cash, shuffled decks) & Quick Mode setup (3 free properties per player, zero turn-0 full color monopolies, 3-house hotel threshold, 1st-bankruptcy net-worth winner with 50% mortgaged & 50% building valuation)
  - Movement, passing MULAI (`+2_000_000`), exact MULAI with `doubleStartBonus` (`+4_000_000`), Free Parking pot house rule
  - Doubles extra turn, 3 consecutive doubles -> Jail without MULAI/landing effect, exiting Jail on doubles without extra turn, failing 3rd jail roll forces Rp 500rb fine
  - Property purchase vs open-clock Auction (starting `100_000`, min increment `100_000`, decliner allowed to bid, pass/resolve winner, no-bid stays unowned, `noAuction` house rule skips auction)
  - Rent: base, 2x monopoly, houses 1–4, hotel, 1–4 transports, 1–2 utilities, `noRentInJail` house rule
  - Even-building rule & bank stock limits (32 houses, 12 hotels), mortgage (`+50%`) & unmortgage (`-55%`)
  - Trade (`PROPOSE_TRADE`, `ACCEPT_TRADE`, `REJECT_TRADE`, `COUNTER_TRADE` max 1 counter, max 3 proposals/turn, active-turn only)
  - `DEBT_RESOLUTION` interactive sell/mortgage, `AUTO_LIQUIDATE_DEBT`, bankruptcy to player (transfers assets) vs Bank (returns unowned)

- [ ] **Step 2: Run tests to verify failure**
  Run: `npm test -w packages/shared`
  Expected: FAIL.

- [ ] **Step 3: Implement `rng.ts` and `engine.ts`**
  Pure immutable transitions returning `{ state, events, error? }`. Update `index.ts`.

- [ ] **Step 4: Run tests to verify pass**
  Run: `npm test -w packages/shared`
  Expected: PASS (all engine tests green).

---

### Task 3: 3-Level AI Decision Engine (`packages/shared`)

**Files:**
- Create: `packages/shared/src/ai.ts`
- Modify: `packages/shared/src/index.ts`
- Test: `packages/shared/src/__tests__/ai.test.ts`

**Interfaces:**
- Consumes: Task 1 & Task 2 (`GameState`, `GameAction`, `applyAction`, `canBuildHouse`, `BOARD_TILES`)
- Produces:
  - `decideAIAction(state: GameState, playerId: string): GameAction | null`
  - `evaluateTradeForAI(state: GameState, playerId: string, offer: TradeOffer): 'accept' | 'reject'`

- [ ] **Step 1: Write failing tests in `packages/shared/src/__tests__/ai.test.ts`**
  Assert:
  - AI chooses valid buy/pass, auction bid/pass, jail exit, debt liquidation, and trade response actions across `santai`, `pintar`, `taipan`
  - **Liveness simulation:** 4-AI match in both `classic` and `quick` modes completes cleanly (winner declared or turn cap reached without any `error` from `applyAction` or stuck phase)

- [ ] **Step 2: Run tests to verify failure**
  Run: `npm test -w packages/shared`
  Expected: FAIL.

- [ ] **Step 3: Implement `ai.ts` and export from `index.ts`**
  Implement cash-reserve thresholds, monopoly completion weights, auction valuation ceiling, even-building upgrades, and debt auto-liquidation priority by difficulty level.

- [ ] **Step 4: Run tests to verify pass**
  Run: `npm test -w packages/shared`
  Expected: PASS.

---

### Task 4: Authoritative Multiplayer Server (`apps/server`)

**Files:**
- Create: `apps/server/package.json`, `apps/server/tsconfig.json`, `apps/server/vitest.config.ts`, `apps/server/Dockerfile`
- Create: `apps/server/src/roomManager.ts`
- Create: `apps/server/src/socketHandlers.ts`
- Create: `apps/server/src/index.ts`
- Test: `apps/server/src/__tests__/roomManager.test.ts`

**Interfaces:**
- Consumes: `@monopoli/shared` (`createInitialGameState`, `applyAction`, `decideAIAction`, all shared types)
- Produces:
  - `RoomManager` class: `createPrivateRoom`, `joinRoomByCode`, `enqueueQuickMatch`, `leaveRoom`, `handleDisconnect`, `handleReconnect`, `startMatch`, `submitAction`, `tickTimers`, `getRoomState`
  - Socket.IO events:
    - Client -> Server: `room:create`, `room:join`, `room:quickmatch`, `room:updateConfig`, `room:addAI`, `room:removePlayer`, `room:start`, `room:leave`, `room:reconnect`, `game:action`, `chat:send`
    - Server -> Client: `room:updated`, `game:state`, `game:events`, `game:error`, `chat:message`, `room:closed`

- [ ] **Step 1: Initialize `apps/server` package & write failing tests in `apps/server/src/__tests__/roomManager.test.ts`**
  Test:
  - Private room creation (6-char code), join, host migration when host leaves
  - Quick Match separate `classic` & `quick` queues + AI backfill
  - Authoritative action validation (rejecting out-of-turn action & low auction bid)
  - Timer expiry handling (45s turn auto-resolve, 15s/10s auction resolve, 30s trade auto-reject)
  - Disconnect 60s grace period -> reconnect succeeds within 60s; after 60s AI takes over permanently

- [ ] **Step 2: Run tests to verify failure**
  Run: `npm test -w apps/server`
  Expected: FAIL.

- [ ] **Step 3: Implement `roomManager.ts`, `socketHandlers.ts`, `index.ts`, `Dockerfile`**
  Wire Express health endpoint (`GET /health`), CORS, Socket.IO handlers, and deterministic server timer ticks + AI step scheduler.

- [ ] **Step 4: Run tests & typecheck to verify pass**
  Run: `npm test -w apps/server && npm run build -w apps/server`
  Expected: PASS with 0 errors.

---

### Task 5: 3D Nusantara Board, Diorama, Tokens, Dice & Dynamic Camera (`apps/mobile`)

**Files:**
- Create: `apps/mobile/package.json`, `apps/mobile/tsconfig.json`, `apps/mobile/vite.config.ts`, `apps/mobile/index.html`, `apps/mobile/src/index.css`
- Create: `apps/mobile/src/audio/sfx.ts`
- Create: `apps/mobile/src/scene/boardLayout.ts` (world-space 3D coordinates for all 40 tiles, house slots, token offsets)
- Create: `apps/mobile/src/scene/Board3D.tsx`
- Create: `apps/mobile/src/scene/NusantaraDiorama.tsx`
- Create: `apps/mobile/src/scene/Tokens3D.tsx`
- Create: `apps/mobile/src/scene/Dice3D.tsx`
- Create: `apps/mobile/src/scene/CameraRig.tsx`
- Create: `apps/mobile/src/scene/GameScene.tsx`

**Interfaces:**
- Consumes: `@monopoli/shared` (`BOARD_TILES`, `TOKEN_DEFS`, `GameState`, `GameEvent`, `formatRupiah`)
- Produces:
  - `<GameScene state={GameState} cameraMode={'overview'|'follow'|'action'} rollingDice={[number,number]|null} onTileClick={(tileIndex: number) => void} />`
  - `sfx` singleton (`playDiceRoll`, `playHop`, `playCash`, `playBuild`, `playAuctionGavel`, `playJail`, `playCard`, `playWin`, `setMuted`, `toggleBgm`)

- [ ] **Step 1: Initialize `apps/mobile` (Vite + React + Tailwind + R3F + Three.js + Zustand + socket.io-client)**
  Install dependencies via npm workspaces and configure Vite alias/transpilation for `@monopoli/shared`.

- [ ] **Step 2: Implement `boardLayout.ts` & `audio/sfx.ts`**
  Exact 11x11 board coordinate math (`tileIndex 0..39 -> [x, y, z, rotationY]`), house/hotel positions, and Web Audio procedural SFX/BGM synthesizer.

- [ ] **Step 3: Implement `Board3D.tsx`, `NusantaraDiorama.tsx`, `Tokens3D.tsx`, `Dice3D.tsx`, `CameraRig.tsx`, `GameScene.tsx`**
  - High-contrast canvas textures for all 40 Nusantara tiles (color header, Indonesian city name, price, icons for corners/transport/utilities/cards).
  - Living center diorama: stylized Monas with golden flame, Borobudur stepped stupa, tropical islands & palm trees, gently animated Nusantara sea, drifting clouds, warm tropical lighting.
  - 8 stylized procedural 3D tokens with hop-by-hop arc animation and optional `.glb` loader path (`GLTFTokenOverride`).
  - 3D tumbling dice landing on exact deterministic values.
  - Responsive camera presets for Landscape & Portrait + smooth `overview` / `follow` / `action` transitions.

- [ ] **Step 4: Verify TypeScript & Vite build**
  Run: `npm run build -w apps/mobile`
  Expected: Build succeeds with 0 errors.

---

### Task 6: Mobile HUD, Modals, Offline Modes & Online Lobby (`apps/mobile`)

**Files:**
- Create: `apps/mobile/src/store/gameStore.ts`
- Create: `apps/mobile/src/components/HomeScreen.tsx`
- Create: `apps/mobile/src/components/LobbyScreen.tsx`
- Create: `apps/mobile/src/components/GameHUD.tsx`
- Create: `apps/mobile/src/components/PropertyCardModal.tsx`
- Create: `apps/mobile/src/components/AuctionModal.tsx`
- Create: `apps/mobile/src/components/ManagePropertiesModal.tsx`
- Create: `apps/mobile/src/components/TradeModal.tsx`
- Create: `apps/mobile/src/components/DebtModal.tsx`
- Create: `apps/mobile/src/components/CardModal.tsx`
- Create: `apps/mobile/src/components/GameOverModal.tsx`
- Create: `apps/mobile/src/components/ChatDrawer.tsx`
- Create: `apps/mobile/src/App.tsx`, `apps/mobile/src/main.tsx`

**Interfaces:**
- Consumes: `@monopoli/shared`, `GameScene`, `sfx`, Socket.IO server events from Task 4
- Produces:
  - Complete playable app supporting: Single Player vs AI (3 levels), Pass & Play (with handoff screen), Online Private Room (6-char code) & Quick Match, Quick Mode, all 4 House Rules, Auto-Save & Resume, full Trade/Auction/Manage/Debt/Jail/Card/Chat/Emotes flows, responsive Portrait & Landscape HUD.

- [ ] **Step 1: Implement `gameStore.ts`**
  Unified Zustand store supporting local mode (calling `applyAction` + `decideAIAction` with timed animation delays + `localStorage` auto-save/resume) and online mode (`socket.io-client` with auto-reconnect token).

- [ ] **Step 2: Implement Home, Lobby, and GameHUD**
  Mobile-first Marmalade-inspired aesthetic (rich Nusantara gold/emerald/indigo palette, tactile buttons, player balance cards, turn timer bar, quick emotes & chat drawer).

- [ ] **Step 3: Implement all gameplay modals & wire `App.tsx`**
  Property card (buy/auction/inspect), real-time open-clock Auction modal, Manage Properties (build/sell/mortgage/unmortgage with live bank house/hotel stock), Trade builder + incoming offer/counter modal, Debt resolution modal, Dana Umum/Kesempatan reveal card, Game Over leaderboard.

- [ ] **Step 4: Build & smoke-test live server + mobile web app**
  Run `npm run build -w apps/mobile` and verify server + client startup & health check cleanly.

---

### Task 7: Capacitor Mobile Packaging, Safe-Area Polish & Build/Deploy Docs

**Files:**
- Create: `apps/mobile/capacitor.config.ts`
- Create: `apps/mobile/public/manifest.webmanifest`
- Modify: `apps/mobile/index.html`, `apps/mobile/src/index.css` (viewport-fit=cover, safe-area padding, touch-action)
- Create: `docs/BUILD-AND-DEPLOY.md`

**Interfaces:**
- Consumes: `apps/mobile/dist` from Task 6 and `apps/server` from Task 4
- Produces:
  - Capacitor-configured mobile project (`appId: 'id.monopoli.nusantara'`, `appName: 'Monopoli Nusantara'`, `webDir: 'dist'`) with `npx cap sync` verified for Android/iOS scaffolding and complete APK/AAB & server deployment guide.

- [ ] **Step 1: Configure Capacitor (`capacitor.config.ts`), PWA manifest, and mobile safe-area CSS**
  Add `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/ios` to `apps/mobile` and run `npx cap add android` (plus iOS config).

- [ ] **Step 2: Write `docs/BUILD-AND-DEPLOY.md`**
  Document exact commands for: local dev (offline & online), testing on phone over Wi-Fi, building `.apk`/`.aab` with Android Studio or GitHub Actions CI, and deploying `apps/server` to Render/Railway/Fly.io.

- [ ] **Step 3: Run full monorepo verification**
  Run: `npm test && npm run build`
  Expected: All unit tests in `packages/shared` and `apps/server` PASS; all TypeScript & Vite production builds succeed with 0 errors.
