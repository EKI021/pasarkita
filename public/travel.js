function serviceTiles(){
  const car='<svg viewBox="0 0 68 52" width="64" height="50" aria-hidden="true"><ellipse cx="34" cy="45" rx="29" ry="4" fill="#92254a" opacity=".14"/><path d="M10 23l7-13q2-4 8-4h18q6 0 8 4l7 13" fill="#a92752"/><path d="M16 21l5-10h26l5 10z" fill="#fff7e8"/><path d="M25 11h8l-7 10h-8z" fill="#f5d3c3"/><g fill="#512536"><rect x="9" y="32" width="10" height="14" rx="4"/><rect x="49" y="32" width="10" height="14" rx="4"/></g><rect x="6" y="20" width="56" height="20" rx="8" fill="#cf3566"/><g fill="#ffedca"><circle cx="16" cy="29" r="4"/><circle cx="52" cy="29" r="4"/></g><path d="M27 31q7 6 14 0" stroke="white" stroke-width="3" stroke-linecap="round" fill="none"/></svg>';
  return '<div class="serviceTiles">'+foodHome()+B('<span class="rideIcon">'+car+'</span><span><strong>Travel<em>Kita</em></strong><small>'+
    (u.travel?.trip?"Lanjutkan perjalanan":"Pesan mobil")+'</small></span>'+I("arrow-right"),()=>api(undefined,{},"travel"),"foodEntry rideEntry")+'</div>';
}
function travelScreen(){
  const driver=u.category==="courier";
  if(!driver&&u.category!=="buyer")return "<p>Masuk dengan akun pembeli untuk memesan mobil.</p>";
  const {trip,offers=[],history=[],occupied}=u.travel||{};
  const action=(r,op,label,question,cls="primary")=>B(label,()=>{
    if(!question||confirm(question))api("travel",{op,tripId:r.id,car:op==="accept"},"travel");
  },cls);
  const route=r=>'<div class="rideRoute"><strong>'+esc(r.origin)+'</strong><strong>'+esc(r.destination)+'</strong></div><b>'+rp(r.price)+' · Tunai</b>'+
    (r.meters?'<small>Jarak lurus '+(r.meters/1000).toLocaleString("id-ID",{maximumFractionDigits:2})+' km</small>':'');
  const states={open:"Mencari pengemudi",assigned:"Menuju titik jemput",arrived:"Pengemudi tiba",riding:"Dalam perjalanan",done:"Selesai",cancelled:"Dibatalkan"};
  if(trip){
    const r=trip;
    const phone=/^\+?[0-9]{8,16}$/.test(r.phone||"")?'<a class="mapLink" href="tel:'+r.phone+'">Telepon pengemudi</a>':"";
    return '<section class="rideBox"><h3>'+states[r.state]+'</h3>'+route(r)+
      (r.driver!=null?'<p>'+esc(r.name)+' · '+esc(r.vehicle)+' · '+esc(r.plate)+'</p>'+phone:'<p>Tawaran berlaku 15 menit. Anda boleh menutup halaman ini.</p>')+
      maps(r.start,"Titik jemput")+maps(r.finish,"Tujuan")+
      (driver&&r.state==="assigned"?action(r,"arrive","Saya sudah tiba"):"")+
      (r.state==="arrived"?(driver?"<p>Menunggu konfirmasi penumpang.</p>":action(r,"board","Saya sudah naik","Nama pengemudi, mobil, dan pelat sudah sesuai?")):"")+
      (r.state==="riding"?(driver?action(r,"finish","Selesaikan perjalanan","Sudah sampai dan menerima pembayaran tunai?"):"<p>Bayar tunai kepada pengemudi saat tiba.</p>"):action(r,"cancel","Batalkan perjalanan","Batalkan perjalanan ini?","link"))+
      B("Perbarui status",()=>api(undefined,{},"travel"),"soft")+'</section>';
  }
  const past=history.length?'<details class="ridePast"><summary>Riwayat perjalanan</summary>'+history.map(r=>'<section class="rideBox">'+states[r.state]+' · '+when(r.created)+route(r)+'</section>').join("")+'</details>':"";
  if(driver){
    if(u.review!=="approved")return '<p>TravelKita memerlukan persetujuan verifikasi mitra.</p>'+go("Verifikasi mitra","partner","primary")+past;
    if(!u.travelCar||!u.vehicle||!u.plate)return "<p>Isi jenis mobil, nomor kendaraan dan centang opsi TravelKita di Preferensi kurir.</p>"+go("Atur mobil TravelKita","driverSettings","primary")+past;
    if(!u.online)return B("Aktifkan status online",()=>api("availability",{online:true},"travel"),"primary")+past;
    if(occupied)return "<p>Selesaikan pengiriman barang terlebih dahulu.</p>"+past;
    return '<h3>Tawaran perjalanan</h3><p>'+esc(u.vehicle)+' · '+esc(u.plate)+'</p>'+go("Ubah kendaraan","driverSettings","link")+
      (offers.map(r=>'<section class="rideBox">'+route(r)+action(r,"accept","Terima perjalanan","Saya menggunakan mobil yang tertera, memiliki izin mengemudi yang berlaku, dan setuju dengan ongkos ini. Nama, nomor telepon dan data mobil dibagikan ke penumpang.")+'</section>').join("")||"<p>Belum ada tawaran perjalanan.</p>")+past;
  }
  return '<h3>Mau ke mana?</h3><p>Tulis nama area atau tempat umum yang bisa dilihat pengemudi. Titik persis dibagikan setelah tawaran diterima.</p>'+
    form("travel",'<input type="hidden" name="op" value="request">'+field("origin","Area jemput")+positionField("start","Titik jemput")+field("destination","Area tujuan")+positionField("finish","Titik tujuan")+
    '<label>Tawaran ongkos tunai (Rp)<input required type="number" min="1" max="999999999" name="price" inputmode="numeric"></label><small style="display:block">Bayar langsung saat tiba. Tawaran berlaku 15 menit.</small>',"Cari pengemudi","travel")+past;
}
