# Team IT · PasarKita 4.9.0

Buka Akun → Dashboard Team IT dengan akun developer, kunci, dan Authenticator. Masa akses tetap lima menit. Jika sesi berakhir, buka Keamanan akses dan masukkan kode baru.

- Armada memuat driver TravelKita dan kurir, termasuk akun yang dibatasi. Pilihan PasarFood aktif atau Barang aktif menyaring kurir menurut tugas. Satu kurir dapat muncul beberapa kali untuk beberapa tugas. Kartu menghitung driver unik. Menunggu driver menghitung permintaan TravelKita yang masih berlaku dan pengiriman yang bisa diambil.
- Segarkan memuat status terbaru. Saat tab Armada terlihat, data diperiksa setiap 5 detik. Status Siap berarti driver memilih online dan tidak sedang bertugas. Kolom Terakhir menunjukkan perubahan tahap tugas menurut WIB. Lokasi hanya tersedia selama driver membagikan GPS untuk tugas aktif.
- Operasional memuat transaksi, laporan, moderasi dan pemulihan. Akun & verifikasi memuat pencarian, persetujuan, pembatasan dan riwayat akses. Tarif memuat pengaturan TravelKita.

## Pembaruan web dan PWA

Naikkan versi package.json dan jalankan npm run build sebelum deploy. Build menyelaraskan footer, versi aset dan public/version.json. Versi stabil mengikuti pola angka.angka.angka.

Halaman mulai 4.8.0 memeriksa versi saat dimuat, kembali terlihat, tersambung kembali dan tiap lima menit saat terlihat. Pengguna versi sebelumnya harus memuat ulang sekali. Popup menunggu dialog ditutup. Nanti menunda popup 24 jam per versi di perangkat bila penyimpanan tersedia. Opsi pembaruan tetap tersedia melalui lonceng. Muat ulang hanya dilakukan setelah konfirmasi.

Notifikasi sistem memerlukan izin perangkat, push aktif dan service worker. Pemeriksaan versi ini berjalan saat aplikasi dibuka, tanpa broadcast ke perangkat yang aplikasinya sudah ditutup. Pembaruan paket Android atau iOS melalui toko aplikasi berada di luar mekanisme ini.

## Peta perjalanan

1. Driver membuka perjalanan TravelKita atau detail pengiriman yang sudah diambil. Tekan Bagikan GPS perjalanan dan izinkan lokasi. Biarkan detail tampil di layar. Penumpang atau pembeli dan toko peserta dapat melihat lokasi tugas terkait. Menutup detail, berpindah aplikasi, menyembunyikan layar atau menekan Berhenti berbagi menghentikan pengiriman. Setelah kembali, aktifkan lagi saat aman.
2. Team IT membuka Armada. Peta mengikuti halaman hasil (20 driver per halaman). Pilih nama atau Lihat GPS pada tugas. Untuk kurir dengan beberapa tugas, hanya tugas yang dibuka dan dibagikan yang memiliki posisi. Panah menunjukkan arah GPS atau arah dari dua pengukuran dengan perpindahan cukup besar. Titik bulat berarti arah belum diketahui. Sinyal menjadi abu-abu setelah 20 detik dan hilang setelah 45 detik tanpa pembaruan. Jejak maksimal 10 titik disimpan di memori sementara. Tidak ada arsip GPS permanen.
3. Tujuan mengikuti tahap tugas. Rute jalan biru dihitung untuk driver terpilih, diperbarui sekitar satu menit sekali. Penyedia rute menerima koordinat posisi dan tujuan. OSRM tidak menyertakan lalu lintas langsung. Gangguan penyedia dapat menghilangkan estimasi. TravelKita menandai perjalanan yang melebihi durasi awal lebih dari 10 menit sejak penumpang naik.
4. Tombol SOS mengirim permintaan ke Team IT tanpa mengaktifkan GPS. Dashboard menampilkan hingga 50 SOS terbuka, terpisah dari filter driver. Setelah menindaklanjuti, tekan Sudah ditindaklanjuti. Nomor tugas, ID driver, waktu dan konfirmasi disimpan di tabel fleet_sos yang dibuat otomatis. Push bergantung pada perangkat dan pengaturan. Fitur ini bukan layanan darurat.
