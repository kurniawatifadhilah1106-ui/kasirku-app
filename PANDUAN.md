# Panduan KasirKu: dari kode ke APK dan Play Store

Semua build dilakukan di **GitHub** (gratis untuk pemakaian ringan). Kamu **tidak perlu** memasang Android Studio.

## Isi paket

| Lokasi | Fungsi |
|---|---|
| `www/` | Aplikasi webmu (HTML/JS/CSS). **Di sinilah kamu mengedit kode.** |
| `www/config.js` | URL dan anon key Supabase. Isi sebelum build. |
| `www/js/native.js` | Fitur khusus Android: bagikan file, struk PDF, tombol Back. |
| `android/` | Proyek Android hasil Capacitor (sudah disiapkan, jarang perlu disentuh). |
| `tests/` | Tes otomatis "black-box" (Playwright), 12 skenario. |
| `.github/workflows/` | Robot GitHub: `build-android.yml` (pilih output), `tes.yml`, `buat-keystore.yml`. |
| `resources/` | Sumber ikon dan splash (oranye, tas belanja "K"). |
| `docs/` | `schema_kasir_terpadu.sql` dan README web lama. |

---

## Langkah 1. Isi `www/config.js`

Buka Supabase, lalu **Project Settings → API**. Salin **Project URL** dan **anon / publishable key**:

```js
window.KASIRKU = {
  url: 'https://xxxx.supabase.co',
  anonKey: 'eyJ...'
};
```

- Jangan pernah memakai `service_role` key.
- Anon key memang terlihat di dalam aplikasi. Itu aman **selama RLS aktif** di semua tabel (skema SQL-mu sudah mengaturnya).
- Kalau dibiarkan kosong, aplikasi menampilkan form setup saat pertama dibuka.

## Langkah 2. (Opsional) Coba di komputer

Butuh [Node.js](https://nodejs.org) 22 ke atas.

```bash
npm install
npm run serve        # buka http://localhost:4173/demo.html (data contoh)
npx playwright install chromium
npm test             # jalankan 12 tes otomatis
```

## Langkah 3. Taruh di GitHub

1. Buat akun di github.com, lalu **New repository**. Pilih **Private**.
2. Unggah isi folder ini ke repo. Cara termudah: **GitHub Desktop** (desktop.github.com). *File → Add local repository* lalu *Publish repository*. Folder tersembunyi `.github` ikut terunggah.
   - Lewat terminal: `git init && git add . && git commit -m "awal" && git branch -M main && git remote add origin <URL-repo> && git push -u origin main`
   - Jangan mengunggah lewat tombol "Upload files" di web. Folder `android/` punya banyak file bersarang dan folder tersembunyi `.github` sering tidak ikut terunggah.
3. Buka tab **Actions**. Workflow "Tes otomatis" langsung jalan. Centang hijau berarti 12 tes lulus.

## Langkah 4. Build APK uji coba pertama

1. Tab **Actions** → **Build Android** → **Run workflow**.
2. Pilih `apk-debug`, biarkan "Jalankan tes otomatis dulu" tercentang, isi nama versi (mis. `1.0.0`).
3. Tunggu sekitar 10–15 menit untuk build pertama (berikutnya lebih cepat karena ada cache).
4. Buka run yang selesai, lalu gulir ke **Artifacts** di bawah dan unduh `kasirku-…-debug-apk`. Isinya zip berisi `app-debug.apk`.
5. Kirim APK ke HP (WhatsApp, Drive, kabel). Ketuk file-nya, izinkan **"Pasang dari sumber ini/tidak dikenal"**, lalu pasang.

### Checklist uji di HP (hal yang tidak bisa dites robot)

- [ ] Login berhasil, dan app tidak "putih kosong"
- [ ] Scan barcode: izin kamera diminta, barcode terbaca
- [ ] Tambah barang + foto dari kamera/galeri
- [ ] Laporan → Unduh PDF dan CSV: muncul menu Bagikan (simpan ke Drive/WhatsApp)
- [ ] Transaksi → buka struk → Cetak struk: PDF struk muncul di menu Bagikan
- [ ] Tombol Back: menutup popup, lalu ke tab Kasir, lalu keluar
- [ ] Mode pesawat → buat transaksi → matikan mode pesawat → badge "menunggu sinkron" hilang
- [ ] Putar layar / buka-tutup app: data aman

## Langkah 5. Kunci tanda tangan (sekali saja, wajib untuk rilis)

Build `apk-release` dan `aab-release` harus ditandatangani dengan **keystore**.

1. Di repo: **Settings → Secrets and variables → Actions → New repository secret**. Buat 3 secret:
   - `ANDROID_KEYSTORE_PASSWORD`: kata sandi bebas (min. 6 karakter)
   - `ANDROID_KEY_ALIAS`: mis. `kasirku`
   - `ANDROID_KEY_PASSWORD`: boleh sama dengan sandi di atas
2. **Actions → Buat keystore (sekali saja) → Run workflow**.
3. Unduh artifact `keystore-JANGAN-DIBAGIKAN` dan ekstrak. Isinya dua file:
   - `kasirku-upload.jks`: **simpan cadangan** di password manager atau penyimpanan aman milikmu.
   - `ISI-INI-KE-SECRET-ANDROID_KEYSTORE_BASE64.txt`: salin seluruh isinya ke secret baru bernama `ANDROID_KEYSTORE_BASE64`.
4. Hapus artifact tadi (Actions → run-nya → ikon sampah). Artifact itu otomatis hilang dalam 1 hari.

> Kalau memilih tidak memakai Play Store dan hanya membagikan APK, kehilangan keystore berarti pengguna harus uninstall lalu install ulang untuk update. Untuk Play Store dengan Play App Signing, upload key yang hilang bisa direset lewat dukungan Google.

Alternatif tanpa workflow (jika Java terpasang):
```bash
keytool -genkeypair -v -keystore kasirku-upload.jks -alias kasirku -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 kasirku-upload.jks          # Mac: base64 -i kasirku-upload.jks
# Windows PowerShell: [Convert]::ToBase64String([IO.File]::ReadAllBytes("kasirku-upload.jks"))
```

## Langkah 6. Bagikan APK rilis ke pegawai

**Actions → Build Android → Run workflow → `apk-release`**. Unduh artifact-nya, lalu bagikan lewat link (Drive, situs, GitHub Releases) atau langsung ke HP.

## Langkah 7. Rilis ke Play Store

Syarat dan aturan bisa berubah, jadi cek ulang di Play Console. Ringkasan per Oktober 2026:

1. **Putuskan ID aplikasi dulu** (default `com.kasirku.app`). ID ini permanen setelah terbit dan harus unik. Kalau mau ganti, lakukan **sebelum build rilis pertama**. Minta saya yang mengubah, karena ada beberapa file yang ikut berubah.
2. Daftar akun **Google Play Console** (biaya sekali bayar US$25, verifikasi identitas).
3. Buat aplikasi baru → isi **store listing**: nama, deskripsi, ikon 512×512, feature graphic 1024×500, minimal 2 screenshot HP.
4. Siapkan **kebijakan privasi** di URL publik, lalu isi **Data safety** (kamera, akun email, data transaksi disimpan di Supabase) dan **rating konten**.
5. Build **`aab-release`** lalu unggah ke **Testing → Closed testing**.
6. **Akun personal yang dibuat setelah 13 Nov 2023** wajib: minimal **12 tester** yang opt-in selama **14 hari berturut-turut**, dan benar-benar memakai app. Setelah itu ajukan **akses produksi** (review sekitar 48 jam sampai 7 hari). Akun organisasi (D-U-N-S) tidak kena aturan ini.
7. Target API: proyek ini sudah `targetSdkVersion = 36` (syarat terbaru). Lihat `android/variables.gradle`.

Tip: jalur **Closed testing** sudah cukup sebagai distribusi privat ke pegawai lewat Play Store, lengkap dengan update otomatis.

## Langkah 8. Update aplikasi nanti

1. Edit file di `www/` (editor di komputer, atau tekan tombol `.` di halaman repo untuk editor web GitHub).
2. Simpan/push. **Tes otomatis jalan sendiri.**
3. **Actions → Build Android → Run workflow**, pilih output. `versionCode` naik otomatis (memakai nomor run), jadi aman untuk Play Store.
4. APK langsung tidak update otomatis di HP. Kirim APK baru dan pasang di atas yang lama (data tetap, asal keystore-nya sama).

Tips menjaga kompatibilitas: jangan mengubah nama kolom/RPC Supabase secara drastis tanpa merilis update aplikasi, karena HP pegawai masih memakai versi lama.

---

## Yang berubah di kode dibanding versi web

- **Unduh PDF/CSV**: di Android memakai menu Bagikan (di browser tetap unduh biasa).
- **Cetak struk dan laporan**: di Android dibuat sebagai PDF (struk 80 mm) lalu dibagikan. Dialog cetak browser tidak ada di WebView.
- **Tombol Back Android**: menutup popup, lalu tab Kasir, lalu keluar.
- **Izin kamera** ditambahkan di `AndroidManifest.xml` untuk scan barcode dan foto barang.
- **Layar penuh Android 15+**: ditangani otomatis oleh Capacitor 8 (`SystemBars`), tidak perlu CSS tambahan.
- **File demo** (`demo.html`, `demo.js`) otomatis dibuang dari APK oleh workflow.
- **Ikon dan splash** baru. Untuk mengganti, timpa file di `resources/` lalu jalankan `npx capacitor-assets generate --android`.

## Batasan yang perlu kamu tahu

- **Printer thermal Bluetooth belum ada.** Struk berupa PDF. Cetak langsung ke printer butuh plugin tambahan, bisa menyusul.
- **Antrean transaksi offline** disimpan di `localStorage` WebView. Kalau pengguna menekan "Hapus data aplikasi" sebelum tersinkron, transaksi itu hilang. Cukup untuk awal; idealnya dipindah ke SQLite nanti.
- **Login butuh internet** pada pertama kali. Setelah itu kasir bisa jalan offline dengan data tersimpan (sama seperti versi web).
- Scan barcode memakai kamera lewat `html5-qrcode`. Kecepatan bervariasi menurut HP.

## Kalau ada masalah

| Gejala | Penyebab / solusi |
|---|---|
| Build rilis gagal: "butuh 4 secret" | Langkah 5 belum lengkap. Cek nama secret persis sama. |
| Tes gagal | Buka run-nya, unduh artifact `laporan-tes` (ada screenshot dan video). |
| Build gagal di Gradle/SDK | Salin 30 baris terakhir log merah dan kirim ke saya. |
| App terbuka tapi layar putih | Cek `www/config.js` dan koneksi internet saat pertama dibuka. |
| "App not installed" di HP | Ada versi lama dengan tanda tangan berbeda (debug vs release). Uninstall dulu. |
| Scan kamera tidak muncul | Izin kamera ditolak. Pengaturan HP → Aplikasi → KasirKu → Izin → Kamera. |
