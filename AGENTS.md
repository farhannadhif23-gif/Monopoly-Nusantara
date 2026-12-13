# AGENTS.md — Monopoli Nusantara 3D

Panduan arsitektur, aturan pengembangan, dan perintah kerja untuk AI agent maupun developer yang bekerja di repositori **Monopoli Nusantara 3D**.

---

## 1. Gambaran Proyek

**Monopoli Nusantara** adalah game papan Monopoli 3D bergaya *Marmalade Game Studio* yang di-ATM (Amati, Tiru, Modifikasi) dengan tema 100% orisinal **Indonesia** (40 petak kota/ikon Nusantara, mata uang Rupiah, 8 bidak lokal, 32 kartu Dana Umum & Kesempatan Indonesia).

- **Mode Permainan:** Main Solo vs AI (3 level: `santai`, `pintar`, `taipan`), Pass & Play / Mode 1 HP 4 Orang (`party_local` Tabletop 2+2 & `express_party` 15 menit + Mini-Event), Online Multiplayer (Private Room 6-karakter & Public Quick Match), Quick Mode, **Mode Oligarki: Perang Anggaran Nusantara (`mode: 'oligarki'`)**, 8 Token Skills (`tokenSkills`), Dynamic Nusantara Events (`activeEvent`), dan House Rules.
- **Target Platform:** Mobile Android & iOS (via Capacitor 7) + Web browser desktop/mobile.

---

## 2. Struktur Monorepo (`npm workspaces`)

```text
monopoli-nusantara/
├── packages/shared/       # Pure TypeScript deterministic game engine, 40 tiles, 32 cards, AI 3 level
│   └── src/
│       ├── types.ts       # Semua tipe GameState, GameAction, GameEvent, RoomState
│       ├── board.ts       # 40 petak Nusantara, 8 bidak, konstanta Rupiah, formatRupiah()
│       ├── cards.ts       # 16 Dana Umum + 16 Kesempatan Indonesia
│       ├── rng.ts         # Deterministic Mulberry32 PRNG (tersimpan di GameState.rngSeed)
│       ├── engine.ts      # createInitialGameState(), applyAction(), calculateNetWorth()
│       └── ai.ts          # decideAIAction(), evaluateTradeForAI()
├── apps/server/           # Node.js + Express + Socket.IO authoritative multiplayer server
│   └── src/
│       ├── roomManager.ts # Room Privat, Quick Match queues, host migration, timers, reconnect, AI runner
│       ├── socketHandlers.ts
│       └── index.ts       # Entrypoint HTTP (/health) + Socket.IO (default port 3001)
├── apps/mobile/           # Vite + React 19 + Three.js (R3F) + Zustand + Tailwind 4 + Capacitor 7
│   ├── capacitor.config.ts
│   ├── android/           # Native Android project (siap buka di Android Studio)
│   └── src/
│       ├── audio/sfx.ts   # Procedural Web Audio SFX (termasuk dice roll/land/double/hop) & 4-track adaptive BGM MP3 + Jukebox
│       ├── store/gameStore.ts # Unified Offline (localStorage auto-save) + Online Socket.IO store, Eco Graphics Preset, diceReveal & turnBanner choreography
│       ├── utils/partyLayout.ts # Mapping kursi sudut 2–4 pemain untuk Tabletop Landscape 2+2
│       ├── scene/         # Board3D (TileBeaconFrame, CornerLandmarks3D, MonopolyCrown3D, JailCage3D), NusantaraDiorama, Tokens3D, Dice3D, CameraRig, GameScene, liveTokenPos
│       └── components/    # HomeScreen, LobbyScreen, GameHUD, PartyTabletopHUD, MiniEventArena, DiceRevealOverlay, OligarkiModals, dan seluruh modal gameplay
├── docs/BUILD-AND-DEPLOY.md
└── MULAI-GAME.bat         # Launcher 1-klik Windows (server + mobile dev + browser)
```

---

## 3. Perintah Utama

Jalankan dari root folder proyek:

```bash
# Jalankan seluruh unit tests (packages/shared + apps/server)
npm test

# Build seluruh workspace (shared -> server -> mobile)
npm run build

# Development lokal (2 terminal terpisah)
npm run dev:server   # http://localhost:3001 (GET /health)
npm run dev:mobile   # http://localhost:5173

# Sinkronkan web build ke native Android Capacitor
cd apps/mobile && npx cap sync android
```

---

## 4. Aturan & Invarian Penting (Jangan Dilanggar)

1. **Pure Deterministic Engine (`packages/shared`):**
   - `packages/shared` **tidak boleh** mengimpor DOM, React, Three.js, atau Node-only API.
   - Semua randomisasi wajib menggunakan `rng.ts` (`state.rngSeed`) agar *save/resume*, replay, dan unit test 100% deterministik.
   - `packages/shared/package.json` `exports["."].import` wajib menunjuk ke `./dist/index.js` agar `node apps/server/dist/index.js` berjalan bersih; Vite di `apps/mobile/vite.config.ts` sudah meng-alias `@monopoli/shared` ke `./src/index.ts`.
2. **Server-Authoritative Online Mode (`apps/server`):**
   - Client hanya mengirim `GameAction` intent yang lolos whitelist ketat `sanitizeClientAction()` (termasuk `CHOOSE_CARD`, `GARUDA_REROLL` tanpa `forcedDice`/`now`, `FAST_TRAVEL_TRANSPORT`, serta 10 aksi Mode Oligarki: `USE_DIRTY_TRICK`, `CHOOSE_MAGNET_SHIFT`, `INITIATE_TAKEOVER`, `RESPOND_TAKEOVER`, `TAKE_LOAN`, `REPAY_LOAN`, `PROPOSE_COALITION`, `RESPOND_COALITION`, `BETRAY_COALITION`, `PLACE_SIDE_BET`; aksi server-only seperti `RESOLVE_AUCTION`, `RESOLVE_TAKEOVER`, `FINISH_BY_NET_WORTH`, dan `AWARD_BONUS_CASH` selalu ditolak dari client). Server memvalidasi lewat `applyAction()` dari `@monopoli/shared` lalu mem-broadcast `room:updated`, `game:events`, dan `game:state`.
   - Timer server: giliran 45 detik (termasuk fallback auto-pilih kartu pertama pada fase `CHOOSE_CARD` dan `shift: 0` pada `AWAITING_MAGNET`), lelang 15 detik awal / reset 10 detik per bid, sidang sengketa Sertifikat Ganda (`AWAITING_TAKEOVER`) 10 detik (auto-`RESOLVE_TAKEOVER`), trade 30 detik, batas waktu `express_party` 15 menit (`FINISH_BY_NET_WORTH`), dan disconnect grace period 60 detik (lewat 60 detik kursi diambil alih AI permanen).
3. **Koreografi Animasi 3D & Dice Reveal (`apps/mobile`):**
   - Urutan aksi saat `ROLL_DICE` wajib 4 tahap (dijaga `rollSeq` & `moveAnimSeq` di `gameStore.ts`):
     1. **`rolling = true`** (~760ms human / ~460ms AI 2x): dadu 3D bergulir & memantul di nampan kayu (`Dice3D.tsx`), kamera zoom ke nampan dadu (`CameraRig.tsx`), `DiceRevealOverlay` menampilkan animasi mengocok tanpa membocorkan angka akhir (`GameHUD` juga menyembunyikan angka akhir dengan `? + ?`).
     2. **`rolling = false, diceReveal = true`** (~1550ms human / ~720ms AI 2x, bisa di-tap atau tekan `Spasi` untuk skip): dadu 3D mendarat mulus dengan `TrayRevealShockwave` + suara `sfx.playDiceLand()` (+ `sfx.playDoubleDice()` jika kembar), kamera tetap menahan fokus di dadu, dan `DiceRevealOverlay` menampilkan kartu hasil dadu visual besar (2 dadu SVG berpips + total + preview tujuan `Maju X petak → Nama Petak` + progress bar + badge `KEMBAR!` / `3x KEMBAR -> PENJARA` / `BEBAS PENJARA` / `TETAP DI PENJARA`) **sebelum bidak mulai bergerak**.
     3. **`diceReveal = false, isAnimatingMove = true`**: bidak melompat petak demi petak (`Tokens3D.tsx`) dengan *squash-and-stretch*, riak pendaratan, suara hop per petak, `liveTokenPositions` untuk `CameraRig`, serta pil dadu mini tetap tampil di atas layar.
     4. **`onTokenMoveComplete` (`isAnimatingMove = false`)**: baru modal aksi (`PropertyCardModal`, `CardModal`, `AuctionModal`, `DebtModal`, `GameOverModal`) muncul dan `stepLocalAI()` boleh lanjut.
   - Jangan ubah `liveTokenPositions` menjadi state React/Zustand karena diperbarui 60fps di `useFrame`.
   - `GameScene.tsx` menggunakan `ACESFilmicToneMapping` (`toneMappingExposure: 1.0`), pencahayaan 3 suasana (`TimeOfDay`: `day` / `sunset` / `night`), Eco Graphics Preset (`graphicsQuality: 'high' | 'eco'`), rim light, dan `<Sparkles>` Nusantara.
4. **Identitas Visual, Kontrol & Aksesibilitas (`apps/mobile`):**
   - Gunakan palet **Nusantara Deep Emerald (`#0C1917` / `#132623`), Warm Mahogany (`#3B1D0E`), dan Amber Gold** dengan tekstur `.bg-nusantara-batik` — hindari gradasi ungu/indigo generik.
   - Pastikan semua tombol aksi (termasuk tombol Penjara & shortcut keyboard `Spasi` untuk PC) terkunci saat `isBusy = rolling || diceReveal || isAnimatingMove` (khusus `Spasi` saat `diceReveal` men-skip jeda reveal dadu).
   - Gunakan `<button type="button">` untuk elemen klik (bukan `<div onClick>`), sertakan `<label htmlFor>` / `aria-label` pada setiap `<input>`, dan jaga fallback `@media (prefers-reduced-motion: reduce)` untuk semua animasi CSS.
5. **Verifikasi Wajib Sebelum Selesai:**
   - Setiap perubahan pada aturan game atau server wajib disertai unit test di `packages/shared/src/__tests__/` (termasuk `oligarki.test.ts` & harness simulasi balance 8 skill bidak `balance.test.ts`) atau `apps/server/src/__tests__/`.
   - Sebelum menganggap tugas selesai, jalankan `npm test` (71+ unit tests: shared + server) dan `npm run build` dan pastikan keduanya exit code 0.
