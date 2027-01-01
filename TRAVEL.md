# TravelKita v4.7.1

Pilih hasil pencarian Photon atau tentukan pin dengan GPS dan peta. Pastikan titik A dan B sesuai. Jarak, waktu, dan harga dihitung server untuk rute mobil. Tarif berlaku tiga menit sejak perhitungan. Pesanan terbuka selama 15 menit. Bayar tunai di tujuan. Pesanan lama tetap menggunakan nilai saat dipesan.

## Pengaturan Worker

Tarif uji dihitung per meter dan dibulatkan ke atas ke rupiah penuh, minimum Rp10.000. Untuk mengubahnya, gabungkan dua variabel berikut ke dalam objek vars yang ada di wrangler.local.jsonc, pertahankan semua konfigurasi lain, lalu deploy ulang.

```json
"vars": {
  "TRAVEL_PER_KM": "4000",
  "TRAVEL_MINIMUM": "10000"
}
```

Untuk perkiraan lalu lintas aktifkan akses Routing API di TomTom, periksa cakupan, ketentuan penggunaan dan kuota akun. Masukkan kunci melalui Terminal dari folder produksi.

```bash
npx wrangler secret put TOMTOM_API_KEY --name pasarkita --config wrangler.local.jsonc
```

Jangan menaruh kunci di kode klien. Bila kunci belum ada atau layanan gagal, aplikasi mencoba OSRM dan menampilkan label estimasi tanpa lalu lintas langsung. Jika rute tidak tersedia, pemesanan diblokir. Estimasi berlaku saat permintaan dibuat dan tidak mencakup waktu tunggu pengemudi.

## Batas uji lapangan

Pencarian menggunakan Photon, tampilan peta menggunakan Leaflet dan ubin OpenStreetMap. Penyedia menerima teks pencarian atau koordinat yang diperlukan. Layanan publik Photon dan OSRM untuk uji coba terbatas, tanpa jaminan kapasitas. Sebelum membuka akses massal, gunakan layanan dengan kuota yang sesuai atau instal server sendiri, tinjau kebijakan ubin dan atribusi, tarif angkutan setempat, serta izin dan perlindungan data. Kunci dan data perjalanan tidak boleh dimasukkan ke log.
