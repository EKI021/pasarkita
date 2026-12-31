# PasarKita 4.2.0

## Aktivasi satu pengelola

Gunakan satu akun pembeli terverifikasi yang hanya dipegang pengelola. Gunakan sandi unik dan aktifkan MFA di email. Setelah deploy, buka Akun saya dan catat ID numerik serta email akun tersebut. Jangan gunakan nomor urut yang ditebak. ID berlaku pada database Worker yang sama.

Jalankan satu per satu di Terminal dari direktori proyek. Masukkan nilai hanya saat Wrangler menampilkan Enter a secret value. Jangan memasukkan nilai pada baris perintah atau di GitHub.

1. Jalankan `npx wrangler secret put DEVELOPER_ACCOUNT --name pasarkita`. Isi dengan ID angka, tanda titik dua dan email huruf kecil tanpa spasi, misalnya `17:pengelola@example.com`. Ganti keduanya dengan data akun sendiri. Jangan sertakan #.
2. Buat dua kunci berbeda dengan pengelola kata sandi. Masing-masing berupa 64 karakter heksadesimal acak. Pada Mac, jalankan `openssl rand -hex 32 | tr -d '\n' | pbcopy` untuk setiap kunci secara terpisah. Simpan masing-masing di brankas terenkripsi sebelum membuat kunci berikutnya.
3. Jalankan `npx wrangler secret put DEVELOPER_KEY --name pasarkita` dan tempel kunci pertama. Kunci ini juga dibutuhkan untuk membuka dashboard.
4. Jalankan `npx wrangler secret put KTP_KEY --name pasarkita` dan tempel kunci kedua. Kunci ini hanya untuk server. Bersihkan papan klip dengan `pbcopy < /dev/null`. Jangan mengganti kunci enkripsi ketika masih ada berkas menunggu pemeriksaan. Kehilangan kunci membuat berkas lama tidak dapat dibaca.
5. Muat ulang situs. Buka Akun saya → Dashboard developer. Masukkan kunci pertama. Filter daftar menurut peran atau status. Gunakan perangkat pribadi dan tutup panel sesudah meninjau. Untuk mencabut akses hapus DEVELOPER_ACCOUNT dari Worker. Ini juga menghentikan penerimaan berkas sampai ada pengelola pengganti.

## Pemeriksaan

Mitra baru membuka Akun saya → Verifikasi mitra setelah OTP. Toko dan dapur perlu menyimpan rekening lebih dahulu. Mitra lama dapat tetap bekerja. Gunakan Minta verifikasi ulang untuk membatasi aktivitas baru dan mengeluarkan produk dari keranjang. Pesanan berjalan tetap bisa diselesaikan. Perubahan rekening mitra terverifikasi memerlukan pemeriksaan ulang.

Periksa kecocokan KTP dan identitas pemohon melalui prosedur resmi yang sah. Verifikasi kepemilikan rekening melalui bank atau penyedia berizin sebelum mencentang konfirmasi. Jangan meminta PIN, OTP, atau kata sandi. Tanpa bukti memadai, tolak dan beri petunjuk perbaikan tanpa menulis data sensitif. Tidak ada integrasi otomatis dengan bank atau Dukcapil.

Berkas KTP dan salinan data pengajuan dienkripsi AES-256-GCM. Keputusan menghapus berkas aktif. Akses kedaluwarsa setelah 7 hari dan alarm membersihkan berkas setiap jam selama ada pengajuan. Cadangan platform dapat memiliki retensi berbeda. Rekening transaksi tetap disimpan oleh sistem pembayaran lama dan terlihat pada pesanan transfer. Log SQLite menyimpan ID, waktu dan tindakan, tanpa foto atau NIK. Dashboard menampilkan 30 kejadian terbaru. Log ini belum tahan perubahan oleh pemilik infrastruktur.

Sebelum menerima dokumen asli, uji dengan lingkungan terpisah. Tetapkan dasar pemrosesan, kebijakan privasi, prosedur penghapusan dan retensi cadangan serta log, kontak pengaduan, pengawasan akses internal dan respons insiden sesuai kebutuhan hukum. Jangan merekam isi permintaan API. Lakukan audit keamanan independen dan uji beban sebelum memperluas penggunaan. Sistem masih memakai satu Durable Object. Tidak ada jaminan kapasitas jutaan pengguna.
