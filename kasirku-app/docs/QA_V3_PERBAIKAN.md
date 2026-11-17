# Checklist pengujian KasirKu V3 - patch perbaikan

> Jalankan seluruh pengujian di project Supabase salinan dan akun uji. Jangan gunakan database transaksi utama sebelum seluruh langkah lulus.

## A. Sebelum migrasi
- [ ] Pastikan backup database dapat dipulihkan.
- [ ] Pastikan file `migrasi_v2.sql`, `migrasi_v3.sql`, `migrasi_v3_tahap2.sql`, dan `migrasi_v3_perbaikan.sql` tersedia.
- [ ] Jalankan setiap file secara berurutan di SQL Editor. Jika satu file gagal, hentikan proses dan simpan pesan error lengkap.
- [ ] Pastikan tidak ada error pada bagian akhir transaksi SQL.

## B. Hak akses dan kerahasiaan modal
- [ ] Admin dapat membuka Barang, Stok, HPP, Produksi, Transaksi, Laporan, Akun, dan Audit.
- [ ] Kasir tidak dapat membuka HPP atau melihat `harga_beli`, `harga_per_satuan`, `hpp_satuan`, `total_modal`, laba, atau margin melalui API.
- [ ] Petugas Stok dapat membuka menu Produksi tanpa diberi izin HPP/modal.
- [ ] Petugas Stok dapat melihat nama/jumlah/riwayat produksi, tetapi nilai HPP dan total modal pada `v_production_runs` harus `NULL`.
- [ ] Pegawai dengan `audit.lihat` tetapi tanpa `modal.lihat` tidak melihat angka modal pada `v_audit_log`.
- [ ] Pegawai tidak dapat memberikan izin yang tidak dimilikinya, tidak dapat mengubah izin sendiri, dan kombinasi izin yang tidak memenuhi dependensi ditolak database.
- [ ] `audit_log` dan `production_runs` tidak dapat dibaca langsung oleh role `authenticated`; gunakan view aman yang disediakan.

## C. Stok barang dan resep pecahan
- [ ] Buat barang toko dengan stok awal, lalu tambahkan stok pecahan melalui menu stok.
- [ ] Buat resep dengan komponen barang toko sebanyak `0,1` atau `0,75` unit per porsi.
- [ ] Simpan resep dan pastikan tidak ada penolakan karena komponen barang toko harus bulat.
- [ ] Jual satu porsi dan pastikan stok komponen berkurang sesuai takaran, misalnya 150 menjadi 149,25.
- [ ] Jika kebutuhan komponen lebih kecil dari presisi 4 desimal, transaksi/produksi harus ditolak dengan pesan yang jelas.
- [ ] Batalkan transaksi dan pastikan jumlah pecahan kembali persis ke stok semula.

## D. Rakitan tanpa stok produk jadi
- [ ] Buat resep, jadikan produk jualan, lalu pilih mode **Tanpa stok produk jadi**.
- [ ] Pastikan produk tampil di Kasir dengan keterangan stok tidak dihitung.
- [ ] Jual produk dan pastikan stok barang warung serta bahan khusus berkurang sesuai resep.
- [ ] Pastikan tidak ada pengurangan stok produk jadi.
- [ ] Jika salah satu komponen tidak cukup, transaksi harus ditolak seluruhnya tanpa mengurangi komponen lain.

## E. Rakitan dengan stok produk jadi
- [ ] Buat resep, jadikan produk jualan, lalu pilih mode **Dengan stok produk jadi**.
- [ ] Catat produksi, misalnya 10 porsi. Pastikan komponen resep berkurang dan stok produk jadi bertambah 10.
- [ ] Pastikan Petugas Stok dapat melakukan langkah produksi dari menu Produksi tanpa melihat modal/HPP.
- [ ] Jual 2 porsi. Pastikan stok produk jadi menjadi 8 dan bahan tidak berkurang lagi.
- [ ] Ubah harga bahan resep setelah batch pertama dibuat. Pastikan modal rata-rata stok lama tidak ditimpa oleh HPP resep baru.
- [ ] Buat batch kedua dengan HPP berbeda. Pastikan `harga_beli` produk menjadi rata-rata tertimbang dan HPP per batch tersimpan di riwayat.
- [ ] Batalkan batch yang belum memiliki pergerakan stok lanjutan. Pastikan stok produk jadi dikurangi dan semua bahan/barang komponen dikembalikan.
- [ ] Coba batalkan batch setelah ada penjualan/koreksi/produksi berikutnya. Sistem harus menolak pembatalan otomatis dan meminta koreksi manual.
- [ ] Ubah mode dari stok dihitung ke tidak dihitung hanya setelah stok produk jadi nol.

## F. Transaksi, pembatalan, laporan, dan shift
- [ ] Kirim permintaan transaksi dua kali dengan `client_id` sama. Pastikan hanya satu transaksi dan satu rangkaian pergerakan stok terbentuk.
- [ ] Batalkan transaksi campuran barang biasa, rakitan tanpa stok, dan rakitan stok jadi. Pastikan sumber stok yang tepat dikembalikan.
- [ ] Pastikan transaksi batal tetap terlihat di Riwayat, tetapi tidak masuk omzet/laba/penjualan produk/dashboard/tutup kas.
- [ ] Pastikan laporan transaksi dan produk hanya menghitung transaksi berstatus selesai.
- [ ] Pastikan laporan Stok Barang memasukkan rakitan dengan stok jadi dan tidak memasukkan rakitan tanpa stok jadi.
- [ ] Pastikan pengguna tanpa `transaksi.semua` tidak dapat memfilter laporan pegawai lain.
- [ ] Pastikan tombol PDF/CSV memerlukan `laporan.unduh`; nilai modal tetap tersembunyi bagi pengguna tanpa `modal.lihat`.
- [ ] Uji pembatalan transaksi V2 lama. Jika pergerakan stok lama tidak berhasil ditautkan, sistem harus menolak pembatalan otomatis dan tidak menebak jumlah stok.

## G. Android, printer, scanner, dan file
- [ ] Jalankan `npm install`, `npx cap sync android`, lalu build APK debug.
- [ ] Pastikan lockfile diperbarui setelah dependensi ML Kit berhasil diunduh; commit `package-lock.json` baru sebelum mengembalikan workflow ke `npm ci`.
- [ ] Uji scanner ML Kit pada kemasan asli; uji fallback kamera web dan input barcode manual.
- [ ] Uji printer Bluetooth fisik: koneksi awal, reconnect satu kali, dan pastikan satu pembayaran tidak mencetak struk ganda.
- [ ] Uji unduh PDF/CSV Android 10+ ke Download/KasirKu dan Android 9- melalui pemilih lokasi.
- [ ] Buka file hasil unduhan dari tombol Buka file.

## H. Hasil yang harus dicatat
Catat versi Android/HP, akun dan role yang digunakan, hasil tiap checklist, pesan error, dan tangkapan layar. Jangan menandai rilis siap pakai jika migrasi SQL, izin, stok, transaksi, printer, atau scanner masih gagal.
