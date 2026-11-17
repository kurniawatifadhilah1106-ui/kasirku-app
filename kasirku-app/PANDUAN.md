# Panduan KasirKu: dari kode ke APK dan Play Store

Semua build dilakukan di **GitHub** (gratis untuk pemakaian ringan). Kamu **tidak perlu** memasang Android Studio.

## Isi paket

| Lokasi | Fungsi |
|---|---|
| `www/` | Aplikasi webmu (HTML/JS/CSS). **Di sinilah kamu mengedit kode.** |
| `www/config.js` | URL dan anon key Supabase. Isi sebelum build. |
| `www/js/native.js` | Jembatan ke Android: bagikan file, tombol Back (plugin didaftarkan lewat `registerPlugin`). |
| `www/js/print.js` | Susunan struk (58/80 mm), ESC/POS untuk printer thermal, struk PDF. |
| `www/js/barcode.js` | Barcode batang EAN-13/Code128, label PDF dan label thermal. |
| `www/js/modul.js` | Pengaturan (QRIS, rekening, kertas, printer), Akun, HPP, pemilih printer. |
| `android/.../BtPrinterPlugin.java` | Plugin printer Bluetooth (SPP) untuk Android. |
| `docs/KASIRKU_V3_FULL_SETUP.sql` | **Setup database lengkap untuk project Supabase BARU/KOSONG.** Database lama: jalankan `migrasi_*.sql` berurutan (lihat `docs/CATATAN_V3.md`). |
| `docs/KEAMANAN.md`, `docs/BACKUP_PEMULIHAN.md` | Status keamanan per risiko dan cara backup/pulihkan. |
| `android/` | Proyek Android hasil Capacitor (sudah disiapkan, jarang perlu disentuh). |
| `tests/` | Tes otomatis "black-box" (Playwright), 44 skenario. |
| `.github/workflows/` | Robot GitHub: `build-android.yml` (pilih output), `tes.yml`, `buat-keystore.yml`. |
| `resources/` | Sumber ikon dan splash (oranye, tas belanja "K"). |
| `docs/` | SQL setup/migrasi, catatan V3, QA, keamanan, backup. |

---

---

## Setup database (WAJIB sebelum build)

**Project Supabase baru/kosong:** SQL Editor → New query → tempel seluruh `docs/KASIRKU_V3_FULL_SETUP.sql` → Run (sekali). Lalu buat user di Authentication → Users dan jadikan admin pertama:
```sql
update public.profiles set role = 'admin', perms = '{}', aktif = true
where id = (select id from auth.users where email = 'EMAIL_ADMIN_KAMU');
```
(`aktif = true` wajib: akun baru selalu mulai nonaktif, termasuk admin pertama.)

**Database lama yang sudah berisi data:** backup dulu (lihat `docs/BACKUP_PEMULIHAN.md`), lalu jalankan berurutan yang belum pernah dijalankan: `migrasi_v2.sql`, `migrasi_v3.sql`, `migrasi_v3_tahap2.sql`, `migrasi_v3_perbaikan.sql`. Jangan jalankan file setup lengkap di database yang sudah berisi data.

Setelah itu isi `www/config.js` (Project URL + anon/publishable key; **jangan** service_role). Atur juga Supabase Auth sesuai `docs/KEAMANAN.md` (rate limit, CAPTCHA, leaked password protection).

## Catatan versi v2 (QRIS, rekening, printer, HPP, akun)

Versi ini menambah QRIS dan rekening transfer, halaman pembayaran berdetail, cetak struk ke printer Bluetooth, HPP, kelola akun, barcode batang, dan mode full online.

### 1. Isi migrasi v2 (sudah termasuk di setup di atas)
Isinya:
- kolom QRIS, rekening, ukuran kertas, dan teks bawah struk di pengaturan toko;
- status **aktif/nonaktif** akun, dan pengaman supaya admin terakhir tidak bisa dinonaktifkan;
- tabel HPP (bahan, rakitan, item rakitan) yang **hanya bisa diakses admin**.

> Akun yang sudah ada otomatis tetap aktif. **Akun baru** (daftar sendiri atau dibuat lewat Dashboard Supabase) mulai dari **nonaktif** sampai admin mengaktifkannya di menu **Akun**. Ini menutup celah kalau pendaftaran publik Supabase masih terbuka.

Kalau lupa menjalankan migrasi, menu baru menampilkan pesan kuning "Database belum dimigrasi".

### 2. Pengaturan Supabase untuk tambah akun dari aplikasi
Menu **Akun → + Tambah akun** membuat akun lewat pendaftaran Supabase. Agar berhasil:
- **Authentication → Providers → Email → "Allow new users to sign up"** harus aktif.
- Kalau **"Confirm email"** aktif, orang yang dibuatkan akun harus konfirmasi lewat email dulu. Untuk toko kecil biasanya dimatikan.
- Alternatif tanpa itu: buat user di **Dashboard → Authentication → Users → Add user**, lalu aktifkan di menu Akun.

### 3. Build ulang APK
Ada izin baru (Bluetooth) dan plugin Android baru, jadi build ulang lewat GitHub Actions seperti biasa dan pasang APK barunya.

## Cara memakai fitur v2

**Halaman pembayaran.** Menampilkan jumlah barang, daftar item beserta harga, dan tombol **− / +** serta **✕** untuk pembeli yang batal membeli sebagian. Total ikut berubah. Kalau semua dihapus, pembayaran otomatis dibatalkan. Metode **QRIS** menampilkan gambar QRIS toko, metode **Transfer** menampilkan daftar rekening (ada tombol Salin).

**QRIS dan rekening (admin).** Menu **Pengaturan → Pembayaran**. Unggah gambar QRIS (bisa diganti atau dihapus kapan saja) dan tambah, ubah, atau hapus rekening/e-wallet sendiri, tanpa menyentuh kode. Nama toko juga diganti di **Pengaturan → Identitas toko**, dan langsung tampil di header serta struk.

**Struk dan printer.**
1. Pasangkan (pairing) printer di **Pengaturan Bluetooth HP** (PIN biasanya `0000` atau `1234`).
2. Di aplikasi: **Pengaturan → Struk dan printer → Pilih printer** (kasir bisa lewat menu **Profil**). Pilihan printer berlaku per HP.
3. Pilih **ukuran kertas 58 mm atau 80 mm** (satu pengaturan untuk semua HP).
4. Tekan **Tes cetak**. Setelah itu tombol **Cetak struk** (setelah bayar, dan di menu Transaksi) langsung mencetak. **Bagikan PDF** tetap tersedia sebagai cadangan.
- Mendukung printer thermal **Bluetooth klasik (SPP) dengan perintah ESC/POS**, yaitu jenis yang paling umum. Printer yang hanya BLE, USB, atau WiFi belum didukung.
- Menu **Transaksi**: ketuk transaksi untuk melihat bukti struk, lalu cetak atau bagikan sebagai PDF.

**HPP (admin).** Menu **HPP** punya dua tab:
- **Bahan**: nama, satuan, harga per satuan (ada bantuan hitung dari harga kemasan). CRUD penuh.
- **Rakitan / resep**: produk jadi dari beberapa bahan. HPP per porsi = (total harga bahan + biaya lain) ÷ hasil porsi. Hubungkan ke produk, lalu tekan **Terapkan ke modal** untuk menyalin HPP ke harga modal produk (atau **Terapkan semua**). Kalau harga bahan naik, HPP rakitan ikut berubah dan tombol Terapkan muncul lagi. Contoh: kopi 10 gram × Rp200 + susu 150 ml × Rp20 + gula 20 gram × Rp15 + biaya lain Rp1.500 = **Rp6.800**.

**Akun dan hak akses (admin).** Menu **Akun**: lihat semua akun, ubah nama, jadikan Admin atau Kasir, aktifkan atau nonaktifkan, dan tambah akun kasir. Admin tidak bisa menurunkan atau menonaktifkan dirinya sendiri, dan sistem menolak kalau itu membuat admin aktif habis. Kasir hanya melihat menu Kasir, Barang (tanpa edit), Transaksi miliknya, dan Profil. Akun nonaktif tidak bisa masuk atau mencatat transaksi.

**Barcode batang.**
- Scan kamera kini membaca barcode batang (EAN-13/8, UPC, Code128/39/93, ITF) dan QR. Di Kasir, barang dengan barcode atau SKU yang sama persis **langsung masuk keranjang**.
- **Scanner barcode USB/Bluetooth** (yang mengetik angka lalu Enter) juga langsung bekerja di kolom pencarian Kasir.
- Form barang: tombol 🎲 membuat barcode EAN-13 internal otomatis, lengkap dengan pratinjau batang.
- Tombol **Label** di daftar barang: cetak lembar label A4 (PDF) atau satu label ke printer thermal.

**Mode full online.** Transaksi hanya bisa dicatat saat ada internet; antrean offline dimatikan. Aktifkan kembali dengan `onlineOnly: false` di `www/config.js`.

## Yang BELUM terbukti
- **Printer asli belum diuji.** Kode Java dikompilasi terhadap API Android sungguhan dan isi cetakan (ESC/POS) diuji lewat tiruan, tapi belum ada uji dengan printer fisik. Kalau tidak mau mencetak, kirim merek/tipe printernya dan pesan error yang muncul.
- Scan kamera di HP asli dan build Gradle pertama juga belum diuji di sini.
- Perbaikan penting: versi sebelumnya memanggil plugin Android dengan cara yang salah (`Capacitor.Plugins`), sehingga **Bagikan PDF/CSV, cetak struk, dan tombol Back kemungkinan tidak jalan di HP**. Sudah diperbaiki dengan `registerPlugin`, dan tes kini meniru perilaku Capacitor yang asli.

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
                     # tampilan baru dengan data contoh: http://localhost:4173/web-demo.html
npx playwright install chromium
npm test             # jalankan 44 tes otomatis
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
- **File demo** (`demo.html`, `web-demo.html`, `demo.js`) otomatis dibuang dari APK oleh workflow.
- **Tampilan baru** (menu bawah di HP, sidebar di layar lebar, tema oranye-kuning) dipasang lewat `www/web.css` dan `www/js/web-shell.js`, dimuat setelah file lama oleh `index.html` dan `web-demo.html`. `demo.html` sengaja dibiarkan bertampilan lama karena dipakai 44 tes otomatis. Untuk kembali ke tampilan lama, hapus dua baris yang memuat file itu dari `index.html`.
- **Ikon dan splash** baru. Untuk mengganti, timpa file di `resources/` lalu jalankan `npx capacitor-assets generate --android`.

## Batasan yang perlu kamu tahu

- Printer yang didukung: thermal **Bluetooth klasik (SPP) ESC/POS**. BLE-only, USB, dan WiFi belum.
- Pembuatan akun dari aplikasi memakai pendaftaran Supabase (lihat bagian Update v2). Pengelolaan penuh (hapus akun, reset password) tetap di Dashboard Supabase.
- Login butuh internet. Mode offline dimatikan secara default (`onlineOnly`).
- Scan barcode memakai kamera lewat `html5-qrcode`. Kecepatan bervariasi menurut HP. Scanner Bluetooth/USB lebih cepat dan stabil.
- Akun nonaktif masih bisa *membaca* daftar barang. Yang diblokir: login di aplikasi, transaksi, dan buka shift.

## Kalau ada masalah

| Gejala | Penyebab / solusi |
|---|---|
| Build rilis gagal: "butuh 4 secret" | Langkah 5 belum lengkap. Cek nama secret persis sama. |
| Tes gagal | Buka run-nya, unduh artifact `laporan-tes` (ada screenshot dan video). |
| Build gagal di Gradle/SDK | Salin 30 baris terakhir log merah dan kirim ke saya. |
| App terbuka tapi layar putih | Cek `www/config.js` dan koneksi internet saat pertama dibuka. |
| Struk tidak keluar di printer | Pastikan printer menyala, sudah di-pairing, dan tidak tersambung ke HP lain. Coba **Tes cetak**. Kalau gagal, cek apakah printer BLE-only. |
| Menu baru menampilkan "Database belum dimigrasi" | Jalankan `docs/migrasi_v2.sql` di Supabase. |
| Akun baru tidak bisa masuk | Akun baru nonaktif. Aktifkan di menu Akun. Cek juga "Confirm email" di Supabase. |
| "App not installed" di HP | Ada versi lama dengan tanda tangan berbeda (debug vs release). Uninstall dulu. |
| Scan kamera tidak muncul | Izin kamera ditolak. Pengaturan HP → Aplikasi → KasirKu → Izin → Kamera. |
