# TravelKita v4.7.5

Pilih saran wilayah Indonesia atau alamat dari Photon atau tentukan pin dengan GPS dan peta. Pastikan titik A dan B sesuai. Jarak, waktu, dan harga dihitung server untuk rute mobil. Tarif berlaku tiga menit sejak perhitungan. Pesanan terbuka selama 15 menit. Bayar tunai di tujuan. Pesanan lama tetap menggunakan nilai saat dipesan.

## Tarif dan pemesanan

Tarif awal Rp5.000 per 2 km atau bagiannya. Dashboard developer → Tarif TravelKita mengatur tarif normal dan satu periode khusus, termasuk hari pertama dan terakhir menurut WIB. Matikan pilihan tarif khusus dan simpan untuk membatalkan jadwal. Semua perubahan dicatat. Nilai TRAVEL_PER_KM dan TRAVEL_MINIMUM versi lama tidak lagi dipakai.

Jika harga berubah sebelum pemesanan, penumpang perlu menghitung ulang. Perjalanan yang sudah dipesan memakai harga sebelumnya. Ongkos TravelKita terpisah dari ongkir.

## Pengemudi

Daftar dengan email tersendiri sebagai Driver TravelKita. Selesaikan verifikasi KTP dan rekening, isi data mobil, aktifkan notifikasi perangkat, lalu pilih Online. Permintaan jemput masuk ke akun pengemudi yang sudah disetujui, memiliki data mobil, tidak dibatasi, dan tidak sedang menjalankan perjalanan. Status Offline tetap menerima pemberitahuan. Aktifkan Online untuk mengambil perjalanan. Suara bergantung pada izin perangkat, browser dan preferensi pengguna.

Kurir barang dan makanan tetap memiliki akun lama. Kurir dapat menuntaskan perjalanan yang terlanjur diambil sebelum pembaruan. Permintaan baru hanya bisa diambil oleh Driver TravelKita. Pemeriksaan SIM, STNK dan kelayakan kendaraan perlu dilakukan terpisah sebelum layanan publik.

## Pengaturan Worker

Untuk perkiraan lalu lintas aktifkan akses Routing API di TomTom, periksa cakupan, ketentuan penggunaan dan kuota akun. Masukkan kunci melalui Terminal dari folder produksi.

```bash
npx wrangler secret put TOMTOM_API_KEY --name pasarkita --config wrangler.local.jsonc
```

Jangan menaruh kunci di kode klien. Bila kunci belum ada atau layanan gagal, aplikasi mencoba OSRM dan menampilkan label estimasi tanpa lalu lintas langsung. Jika rute tidak tersedia, pemesanan diblokir. Estimasi berlaku saat permintaan dibuat dan tidak mencakup waktu tunggu pengemudi.

## Batas uji lapangan

Pencarian jalan menggunakan Photon, tampilan peta menggunakan Leaflet dan ubin OpenStreetMap. Penyedia menerima teks pencarian atau koordinat yang diperlukan. Layanan publik Photon dan OSRM untuk uji coba terbatas, tanpa jaminan kapasitas. Sebelum membuka akses massal, gunakan layanan dengan kuota yang sesuai atau instal server sendiri, tinjau kebijakan ubin dan atribusi, tarif angkutan setempat, serta izin dan perlindungan data. Kunci dan data perjalanan tidak boleh dimasukkan ke log.

## Pencarian wilayah dan pelacakan

Hasil bertanda Pusat wilayah menunjukkan perkiraan lokasi. Perbesar peta dan geser pin ke tempat yang tepat. Tekan Pesan TravelKita setelah harga tampil. Buka Pesanan → Lacak perjalanan TravelKita untuk memantau pengemudi. Tekan Saya sudah naik setelah masuk kendaraan.

Indeks di public/geo berasal dari [GeoNames Indonesia](https://download.geonames.org/export/dump/ID.zip) © [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Nama dan koordinat disaring, dilengkapi informasi wilayah dari public/wilayah-2025.json, lalu dipisah berdasarkan huruf awal. Indeks sudah disertakan. Untuk membuat ulang, ekstrak ID.txt dan jalankan `python3 scripts/travel-index.py ID.txt`.

Jika OSRM utama gagal merespons atau datanya rusak, TravelKita mencoba OSRM routing.openstreetmap.de, maksimal sekali per detik per Market. Kedua layanan publik hanya untuk uji terbatas. Respons NoRoute atau NoSegment meminta pengguna memeriksa akses jalan. Jika layanan tidak tersedia, kedua pin tetap terlihat selama formulir terbuka. Tarif hanya dibuat dari rute jalan yang lolos pemeriksaan.

Worker menggunakan redirect manual untuk pencarian dan rute. Respons pengalihan tidak diikuti. Uji Miniflare menjalankan fetch bawaan Worker dan menyimulasikan respons di batas jaringan.
