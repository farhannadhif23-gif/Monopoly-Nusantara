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

## 3. Deploy Server Multiplayer Online (`apps/server`)

`apps/server/Dockerfile` sudah siap deploy ke **Render**, **Railway**, atau **Fly.io**:
- **Render / Railway:** Hubungkan repo, pilih root directory proyek dan arahkan Dockerfile ke `apps/server/Dockerfile`, port `3001`, health check `/health`.
- Setelah live, masukkan URL HTTPS server tersebut ke `VITE_SERVER_URL` sebelum build mobile atau langsung di kolom **URL Server Multiplayer** pada menu **Mabar Online**.

---

## 4. Menjalankan Seluruh Pengujian & Build Monorepo

```bash
npm test
npm run build
```
