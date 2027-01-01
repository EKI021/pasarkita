# Team IT · PasarKita 4.8.0

Buka Akun → Dashboard Team IT dengan akun developer, kunci, dan Authenticator. Masa akses tetap lima menit. Jika sesi berakhir, buka Keamanan akses dan masukkan kode baru.

- Armada memuat driver TravelKita dan kurir, termasuk akun yang dibatasi. Pilihan PasarFood aktif atau Barang aktif menyaring kurir menurut tugas. Satu kurir dapat muncul beberapa kali untuk beberapa tugas. Kartu menghitung driver unik. Menunggu driver menghitung permintaan TravelKita yang masih berlaku dan pengiriman yang bisa diambil.
- Segarkan memuat status terbaru. Saat tab Armada terlihat, data diperiksa setiap 30 detik. Status Siap berarti driver memilih online dan tidak sedang bertugas. Kolom Terakhir menunjukkan perubahan tahap tugas menurut WIB. Tampilan ini tidak melacak lokasi perangkat.
- Operasional memuat transaksi, laporan, moderasi dan pemulihan. Akun & verifikasi memuat pencarian, persetujuan, pembatasan dan riwayat akses. Tarif memuat pengaturan TravelKita.

## Pembaruan web dan PWA

Naikkan versi package.json dan jalankan npm run build sebelum deploy. Build menyelaraskan footer, versi aset dan public/version.json. Versi stabil mengikuti pola angka.angka.angka.

Halaman mulai 4.8.0 memeriksa versi saat dimuat, kembali terlihat, tersambung kembali dan tiap lima menit saat terlihat. Pengguna versi sebelumnya harus memuat ulang sekali. Popup menunggu dialog ditutup. Nanti menunda popup 24 jam per versi di perangkat bila penyimpanan tersedia. Opsi pembaruan tetap tersedia melalui lonceng. Muat ulang hanya dilakukan setelah konfirmasi.

Notifikasi sistem memerlukan izin perangkat, push aktif dan service worker. Pemeriksaan versi ini berjalan saat aplikasi dibuka, tanpa broadcast ke perangkat yang aplikasinya sudah ditutup. Pembaruan paket Android atau iOS melalui toko aplikasi berada di luar mekanisme ini.
