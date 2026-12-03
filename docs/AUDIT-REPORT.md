# Laporan Audit — Monopoli Nusantara 3D

**Tanggal Audit:** 30 November 2026  
**Skill Acuan yang Digunakan:** `threejs-materials-lighting`, `performance-optimization`, `game-feel`, `game-ui-ux`, `audio-design`, `auditing-game-screen-readability`  
**Status Saat Ini:** Fungsional penuh (`npm test` 25/25 lulus, `npm run build` & `npx cap sync android` sukses). Dokumen ini mencatat daftar kekurangan terprioritas untuk fase pembaruan berikutnya.

---

## Ringkasan Prioritas

| Prioritas | Jumlah Temuan | Fokus Utama |
| :--- | :---: | :--- |
| **P0 (Kritis / Dampak Tertinggi)** | 4 | IBL/Refleksi PBR 3D, Draw Calls & Instancing, Overlap HUD Portrait HP, Audio Bus & Limiter |
| **P1 (Penting / Upgrade Gacor)** | 7 | Lighting/Shadow tuning, Bundle Splitting, Delay Cash Popup, Camera Shake, Partikel 3D, SFX Variation, Modal Esc/Focus |
| **P2 (Polish Tambahan)** | 5 | Clearcoat PBR, Bug 1-sisi `TileBeaconFrame`, Font mini `<10px`, Toggle Reduce Motion, Adaptive BGM |

---

## 1. Three.js Materials & Lighting (`threejs-materials-lighting`)

- **[P0] Belum ada Image-Based Lighting (`scene.environment`):** `apps/mobile/src/scene/GameScene.tsx` belum memasang `RoomEnvironment` PMREM / `<Environment>`, sehingga material metalik (kuningan papan, Garuda, Monas, paku nampan dadu, kaca SCBD) memantulkan gelap dan terlihat kusam.
- **[P1] Kalibrasi Key Light PBR & Shadow Frustum Depth:** `sunIntensity` hanya `1.5` (PBR modern idealnya `2.0–2.8` dengan ambient lebih rendah) dan `shadow-camera-near` / `shadow-camera-far` belum dikunci ketat (`2..52`).
- **[P2] Material Hero Masih Datar:** Dadu gading (`Dice3D.tsx`) & permukaan laut (`NusantaraDiorama.tsx`) belum memakai `MeshPhysicalMaterial` (`clearcoat`) atau tekstur roughness/bump prosedural untuk kayu mahoni.

## 2. Performa & Optimasi (`performance-optimization`)

- **[P0] Draw Calls Tinggi pada Mesh Berulang:** 85 bintang, 18 kunang-kunang, 12 tiang viaduct, 8 lampion teratai, belasan pohon palem, dan rumah Joglo masih berupa `<mesh>` individual. Konversi ke `InstancedMesh` & shared geometry/material dapat memangkas >60% draw calls untuk 60 FPS stabil di Android mid-range.
- **[P1] Bundle JS Tunggal `1.40 MB` (`382 KB` gzip):** Perlu `manualChunks` di `apps/mobile/vite.config.ts` dan `React.lazy()` untuk `GameScene` agar *initial load* jauh lebih cepat.
- **[P2] Bug Animasi `TileBeaconFrame` (`Board3D.tsx`):** Hanya 1 dari 4 sisi bingkai emas yang memegang `matRef`, sehingga 3 sisi lainnya statis.

## 3. Readability & UI/UX (`auditing-game-screen-readability` + `game-ui-ux`)

- **[P0] Potensi Overlap Overlay di Layar HP Portrait:** Header atas `GameHUD` bisa setinggi `140–155px` di layar portrait, sedangkan `DiceRevealOverlay` (`top-16`), `TurnBanner` (`top-20`), dan `CardModal`/`cashPopups` (`top-24`) berisiko menimpa strip pemain.
- **[P1] `cashPopups` Muncul Terlalu Cepat:** Popup `+Rp / -Rp` muncul saat dadu masih dikocok (sebelum bidak mendarat), membocorkan hasil transaksi.
- **[P1] Navigasi Keyboard (`Esc` & Focus Trap) pada Modal:** Modal belum menutup dengan `Escape` dan belum mengunci fokus di dalam dialog.
- **[P2] Ukuran Teks Mini `< 10px` pada Kartu Pemain:** Naikkan teks `text-[8px]`/`text-[9px]` di `GameHUD.tsx` minimal ke `10px`.

## 4. Game Feel & Juice (`game-feel`)

- **[P1] Belum Ada Trauma-Based Camera Shake:** Tambahkan `addCameraTrauma(amount)` di `CameraRig.tsx` untuk momen dampak (dadu kembar, masuk Penjara, sewa besar, bangkrut).
- **[P1] Efek Selebrasi 3D:** Tambahkan burst partikel saat bangun Rumah/Hotel dan konfeti saat `GameOverModal`.
- **[P2] Toggle Pengaturan `reduceMotion` di HUD/Menu.**

## 5. Audio Design (`audio-design`)

- **[P0] Belum Ada Audio Bus Graph (`Master` / `SFX` / `BGM`) + Limiter:** Di `sfx.ts`, semua oscillator langsung ke `ctx.destination` tanpa `DynamicsCompressorNode`, tanpa slider volume terpisah, dan tanpa *ducking* BGM saat SFX besar.
- **[P1] Variasi Pitch/Volume pada SFX Berulang (`playHop`, `playCash`):** Hilangkan efek monoton saat bidak melompat banyak petak.
- **[P2] BGM Gamelan Adaptif:** Variasikan intensitas BGM saat Lelang / Late Game.
