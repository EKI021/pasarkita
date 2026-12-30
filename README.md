# PasarKita (Cloudflare Workers)

Tampilan di `public/`, server di `src/`, database SQLite di Durable Object.
Versi lama (server di Mac) tersimpan di branch `versi-mac`.

    npm install
    npm run dev      # uji lokal
    npm run deploy   # deploy

Workers Builds: build command `npm run build`, deploy command `npx wrangler deploy`.
Di Worker yang melayani URL publik, buka Settings → Variables and Secrets (runtime). Tambahkan GMAIL_USER dan GMAIL_APP_PASSWORD sebagai Secret, lalu Deploy. Gunakan sandi aplikasi Google 16 karakter. Jangan simpan di Git. Opsional GOOGLE_CLIENT_ID.

## Uji transaksi v2.1.0

Gunakan tiga profil browser terpisah agar sesi tidak saling mengganti. Biarkan tab aktif untuk melihat pembaruan otomatis setiap 8 detik. Tombol Perbarui tersedia di Pesanan. Belum ada notifikasi push saat aplikasi ditutup.

1. Penjual membuka Toko Saya, lalu Pengiriman & pembayaran. Simpan koordinat tempat jemput dengan GPS atau dua angka lintang dan bujur dari Google Maps. Isi rekening transfer dan unggah QRIS statis resmi jika menerima pembayaran tersebut. Periksa nama merchant dan hasil pemindaian sebelum membuka pembayaran.
2. Pembeli memilih produk dan membuka Checkout. Isi alamat dan titik tujuan. Pilih COD, QRIS atau Transfer lalu hitung ongkir. Periksa total sebelum membuat pesanan. Keranjang beberapa toko dipisah menjadi pesanan per toko. Semua toko harus mendukung metode pilihan.
3. Ongkir tiap toko adalah Rp2.000 untuk setiap 2 km jarak garis lurus, dibulatkan ke atas dengan minimum Rp2.000. Misalnya 2.001 meter dikenai Rp4.000. Rute jalan di Google Maps dapat lebih panjang.
4. COD bisa langsung dikemas. Untuk QRIS atau transfer, buka detail pesanan, bayar ke toko sesuai nominal, lalu masukkan referensi. Penjual harus memeriksa mutasi sebelum mengonfirmasi. Referensi tidak membuktikan pembayaran. Belum ada integrasi bank, penagihan otomatis atau pengembalian dana otomatis.
5. Penjual membuka Pesanan toko, memilih Kemas pesanan lalu Cari kurir. Kurir membuka Pesanan, mengambil satu tugas, memeriksa titik jemput dan tujuan, mengonfirmasi pengambilan dan memulai pengantaran. Kurir lain tidak bisa mengambil tugas yang sama.
6. Pembeli mengonfirmasi penerimaan setelah barang diterima dan pembayaran selesai. Pada COD kurir menyetorkan harga produk ke toko dan menahan ongkir. Pada pembayaran non-tunai toko membayar ongkir ke kurir. Penerima mencatat penerimaan dana setelah uang benar-benar diterima.
7. Gunakan Chat pesanan untuk ketiga pihak atau pesan pribadi untuk peserta dan teman. Bagikan GPS mengirim titik sesaat. Pratinjau peta memakai OpenStreetMap saat dibuka. Navigasi membuka Google Maps. Bagikan nomor menampilkan nomor ke peserta dan tombol telepon membuka dialer perangkat. Jangan bagikan lokasi rumah atau nomor pribadi di luar pihak yang dipercaya.

Pesanan lama tidak dikenai biaya baru. Untuk pesanan lama tanpa koordinat gunakan Bagikan GPS lewat chat. Uji lokal dengan npm test dan npm run build.
