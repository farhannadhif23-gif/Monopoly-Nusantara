# Laporan Audit v2.0 — Monopoli Nusantara 3D (Pasca Phase 1–3)

**Snapshot Audit:** Commit `f7f80ba` + perubahan lokal `GameScene.tsx` (`npm test`: **58/58 lulus** — 43 shared + 15 server)  
**Skill Acuan:** `auditing-gameplay-implementation-coverage`, `implementing-gameplay-invariants`, `evaluating-gameplay-balance`, `auditing-game-screen-readability`, `game-ui-ux`, `audio-design`, `performance-optimization`, `threejs-materials-lighting`

---

## Ringkasan Prioritas

| Prioritas | Jumlah | Fokus Utama |
| :--- | :---: | :--- |
| **P0 (Kritis)** | 3 | Soft-lock `CHOOSE_CARD` Angklung Online, `FAST_TRAVEL_TRANSPORT` & `useGarudaReroll` diblokir server, `express_party` tidak timeout di server |
| **P1 (Penting)** | 5 | Anti-spam & tie-breaker `MiniEventArena`, overlap pad HP kecil, timer giliran bocor saat Mini-Event, 4 file `.wav` 6.15 MB, uji balance 8 skill bidak |
| **P2 (Polish)** | 2 | Review lighting uncommitted `GameScene.tsx`, update `AGENTS.md` untuk Phase 1–3 |

---

## P0 — Kritis
1. **`[OBL-ONLINE-01]` Soft-Lock Permanen `CHOOSE_CARD` (Angklung) di Mode Online:** `apps/server/src/socketHandlers.ts` (`sanitizeClientAction`) belum me-whitelist `CHOOSE_CARD`, dan `apps/server/src/roomManager.ts` (`tickTimers`) belum punya fallback timeout untuk `phase === 'CHOOSE_CARD'`.
2. **`[OBL-ONLINE-02]` Garuda Reroll & Festival Mudik Fast Travel Diblokir Server:** `sanitizeClientAction` membuang `useGarudaReroll` pada `ROLL_DICE` dan menolak `FAST_TRAVEL_TRANSPORT`.
3. **`[OBL-ONLINE-03]` `express_party` Tanpa Timeout di Server:** `roomManager.ts` menerima mode `express_party` di `VALID_MODES`, tetapi `tickTimers()` belum mengecek `gs.partyDeadline` untuk mengeksekusi `FINISH_BY_NET_WORTH`.

## P1 — Penting
4. **`[INV-MINI-01]` Invariant & A11y `MiniEventArena.tsx`:** Tambah cooldown minimal (~45ms) per pemain agar tidak bisa exploit multi-jari, perbaiki tie-breaker (jangan selalu menangkan P1 saat seri), dan tambahkan `role="dialog" aria-modal="true"` / `useModalA11y`.
5. **`[OBL-HUD-01]` Overlap Pad Sudut `MiniEventArena.tsx` di HP Kecil:** `w-[210px]` kiri+kanan (`444px`) melebihi layar portrait `360–412px`; gunakan lebar responsif (`w-[44vw] max-w-[230px]`).
6. **`[OBL-PARTY-01]` Turn Timer `PartyTabletopHUD.tsx` Bocor Saat Mini-Event:** Tambahkan `|| st.activeMiniEvent` pada guard pause interval timer giliran.
7. **`[PERF-AUDIO-01]` Aset Musik `.wav` 6.15 MB:** Konversi 4 file `apps/mobile/public/audio/music/bgm_*.wav` ke `.mp3`/`.ogg` untuk memangkas ukuran ~85–90% (`< 800 KB`).
8. **`[BAL-SKILL-01]` Uji Balance 8 Skill Bidak:** Tambahkan simulasi multi-seed (200+ match 4-AI) di `packages/shared` untuk membandingkan win-rate 8 bidak (mis. Monas/Bajaj pasif berulang vs Wayang 1x pakai).

## P2 — Polish
9. **`[VIS-LIGHT-01]` Review Diff `GameScene.tsx`:** Penurunan `sunIntensity` (`2.45 -> 1.38`), `envIntensity` (`0.72 -> 0.34`), dan `exposure` (`1.04 -> 0.90`) bisa membuat metalik emas terlihat agak redup; evaluasi ulang rasio key/env.
10. **`[DOC-SYNC-01]` Update `AGENTS.md`:** Sinkronkan dokumentasi arsitektur & invarian dengan seluruh fitur Phase 1–3.
