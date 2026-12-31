# PasarKita 4.4.1 • uji lapangan

Gunakan branch lapangan-v4.4.1. Jangan ikuti instruksi aktivasi Xendit di dokumen lama. Tidak perlu kunci pembayaran. Simpan cadangan dan bookmark pemulihan secara privat. Pastikan tidak ada pencairan atau setoran platform lama yang belum diselesaikan sebelum berpindah.

- COD. Pembeli menyerahkan total ke kurir saat menerima barang. Kurir menyimpan ongkir dan menyetor nilai barang ke toko. Toko mengonfirmasi setelah menerima uang.
- Transfer. Bayar total per toko termasuk ongkir ke rekening di detail pesanan. Periksa nama penerima. Abaikan perubahan rekening lewat chat. Kirim hanya nomor referensi transaksi. Toko mencocokkan mutasi masuk dan nominal sebelum menyetujui. Jika referensi salah, minta perbaikan tanpa meminta pembayaran kedua. Setelah selesai toko membayar ongkir ke kurir. Kurir mengonfirmasi penerimaan.
- Pesanan QRIS lama tetap dapat diselesaikan. Laporan mencatat transaksi selesai dan tidak menggerakkan uang. Refund dan sengketa harus ditangani manual.

Sebelum membuka uji coba, periksa rekening, GPS dan izin setiap penguji. Coba satu pesanan COD dan satu transfer bernilai kecil dengan pihak yang setuju. Cocokkan mutasi, stok, bukti antar dan setoran. Jangan kirim PIN, OTP, atau kredensial lewat chat.

## v4.5.0 — Perjalanan kurir

1. Gunakan HTTPS. Setelah mengambil tugas, buka detail pesanan sebagai kurir. GPS di beranda hanya membantu mencari tugas. Untuk membagikan posisi, tekan **Bagikan GPS perjalanan** dan izinkan akses lokasi.
2. Buka pesanan yang sama sebagai pembeli dan penjual. Periksa marker kurir dan toko di peta. Sesudah pengambilan barang, tujuan beralih ke alamat pembeli. Titik GPS hanya disimpan sementara di memori Worker. Peta memakai ubin OpenStreetMap yang dapat mengungkap area peta kepada penyedia. Tautan navigasi membuka Google Maps.
3. Pembaruan dilakukan sekitar 10 detik setelah permintaan sebelumnya selesai. Estimasi memakai jarak lurus dengan asumsi 20 km/jam, tanpa kondisi jalan atau waktu tunggu toko. Ongkir tetap dihitung dari toko ke alamat pembeli.
4. Tekan **Berhenti berbagi**, tutup detail, pindah aplikasi, atau selesaikan pengantaran. Saat berpindah ke Google Maps, berbagi dijeda dan perlu diaktifkan lagi. Jika sinyal putus, posisi terakhir tidak tersedia lewat API setelah 45 detik tanpa pembaruan. Aktifkan ulang setelah sesi berakhir.
5. Uji dengan pengguna yang menyetujui di Android dan iOS. Periksa izin ditolak, sinyal lemah, akun lain, bukti pengiriman, dan konfirmasi penerimaan. Kurir tetap dapat memproses pesanan tanpa GPS. Jangan mengoperasikan ponsel sambil berkendara.
