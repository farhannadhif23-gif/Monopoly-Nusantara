# Panduan Menjalankan, Build APK/iOS, & Deploy Server — Monopoli Nusantara

## 1. Menjalankan Secara Lokal (PC & Browser HP di Wi-Fi yang Sama)

Buka dua terminal di root proyek `monopoli-nusantara`:

```bash
# Terminal 1: Jalankan Server Multiplayer (port 3001)
npm run dev:server

# Terminal 2: Jalankan Aplikasi Mobile 3D (port 5173, expose ke jaringan lokal)
npm run dev:mobile
```

- Buka di PC: `http://localhost:5173`
- Buka di HP (Wi-Fi yang sama): cek IP PC kamu (mis. `http://192.168.1.10:5173`), dan di Lobby Online masukkan URL server `http://192.168.1.10:3001`.

---

## 2. Build Aplikasi Android (`.apk` / `.aab`) dengan Capacitor

Proyek `apps/mobile` sudah dikonfigurasi dengan **Capacitor 7** (`appId: id.monopoli.nusantara`).

### Prasyarat (di PC/Mac yang memiliki Android Studio)
1. Install **Android Studio** (termasuk Android SDK & JDK 17).
2. Set URL server online produksi saat build (opsional, bisa juga diubah di dalam aplikasi):
   ```bash
   # PowerShell
   $env:VITE_SERVER_URL="https://server-monopoli-kamu.onrender.com"
   npm run build -w apps/mobile
   ```
3. Sinkronkan ke proyek native Android:
   ```bash
   cd apps/mobile
   npx cap add android   # cukup sekali di awal
   npx cap sync android
   npx cap open android
   ```
4. Di Android Studio, klik **Build > Build Bundle(s) / APK(s) > Build APK(s)** untuk menghasilkan file `.apk` siap install di HP Android.

### Untuk iOS (khusus macOS dengan Xcode)
```bash
cd apps/mobile
npx cap add ios
npx cap sync ios
npx cap open ios
```

---

## 3. Deploy 1-Link Siap Mabar (Render / Railway — Web 3D + Server Sekaligus)

`apps/server/Dockerfile` membangun **Web 3D (`apps/mobile/dist`) + Server Multiplayer (`apps/server`)** dalam 1 container sehingga cukup 1 URL publik (mis. `https://monopoli-nusantara.onrender.com`) — teman tinggal buka link di browser HP lalu langsung klik **Mabar Online** tanpa perlu mengetik URL server secara manual.

### Deploy Cepat di Render (Gratis via `render.yaml`)
1. Buka [dashboard.render.com](https://dashboard.render.com) → **New +** → **Blueprint**.
2. Pilih repository GitHub `Monopoly-Nusantara` → Render otomatis membaca `render.yaml`.
3. Klik **Apply** → tunggu build selesai (~3–5 menit) → bagikan URL `https://*.onrender.com` ke teman untuk langsung mabar!

### Deploy Cepat di Railway (via `railway.json`)
1. Buka [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub repo** → pilih `Monopoly-Nusantara`.
2. Railway otomatis memakai `railway.json` & `apps/server/Dockerfile` dengan health check `/health`.
3. Di tab **Settings → Networking**, klik **Generate Domain** lalu bagikan URL HTTPS tersebut ke teman.

*(Jika kamu juga membuat APK Android Capacitor, cukup masukkan URL HTTPS Render/Railway tersebut ke `VITE_SERVER_URL` saat build mobile atau langsung di kolom **URL Server Multiplayer** pada menu **Mabar Online**.)*

---

## 4. Menjalankan Seluruh Pengujian & Build Monorepo

```bash
npm test
npm run build
```
