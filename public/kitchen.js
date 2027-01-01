const isKitchen=()=>u?.category==="food";
const isMerchant=()=>isKitchen()||u?.category==="seller";
const needsSetup=()=>(isKitchen()||u.goodsOnly)&&(!u.pickup||!u.bank);
function rolePicker(){
  const roles=[
    ["buyer","Pembeli","Belanja dan pesan makanan",0],
    ["seller","Penjual","Jual barang dan kelola stok",1],
    ["courier","Kurir","Antar barang dan makanan",2],
    ["food","PasarFood","Kelola menu dan dapur",3],
    ["travelDriver","Driver TravelKita","Jemput dan antar penumpang dengan mobil",4]
  ];
  return '<fieldset class="rolePicker"><legend>Pilih jenis akun</legend><div>'+
    roles.map(([key,title,text,i])=>'<label><input type="radio" required name="category" value="'+key+'"><img alt="" src="'+(i===4?'travel-car.svg':'rose-'+i+'.webp')+'"><b>'+title+'</b><small>'+text+'</small></label>').join("")+
    '</div></fieldset><small id="roleInfo" role="status">Pilih sesuai kegiatan Anda. Jenis akun tidak bisa diganti setelah aktivasi.</small>';
}
document.addEventListener("change",e=>{
  if(!e.target.matches(".rolePicker input"))return;
  $("roleInfo").textContent={
    buyer:"Pilih produk, pesan makanan, dan pantau pengiriman. KTP tidak diperlukan.",
    travelDriver:"Pengemudi mobil khusus penumpang. Verifikasi KTP dan rekening, lalu lengkapi data mobil.",
    courier:"Daftarkan rekening pribadi dan KTP saat verifikasi setelah aktivasi. Hanya kurir yang disetujui dapat mengambil tugas.",
    seller:"Setelah aktivasi, simpan nama toko, lokasi, dan rekening. Ajukan verifikasi KTP sebelum menjual barang.",
    food:"Setelah aktivasi, isi nama dapur, lokasi, dan rekening. Ajukan verifikasi KTP sebelum menambah menu."
  }[e.target.value];
  const google=$("googleButton");
  if(google&&!google.querySelector("iframe"))mountGoogle(google);
});
function bankFields(){
  if(!isKitchen()&&!u.goodsOnly)return '<label>Transfer • Bank, nomor rekening, nama pemilik<input name="bank" maxlength="150" value="'+esc(u.bank||"")+'"></label>';
  const [bank="",number="",holder=""]=(u.bank||"").split(" | ");
  return '<p>Rekening wajib untuk berjualan. Pembeli yang memilih transfer akan melihat data ini. Jangan masukkan PIN atau OTP.</p>'+
    '<label>Nama bank<input required maxlength="45" name="bankName" value="'+esc(bank)+'"></label>'+
    '<label>Nomor rekening<input required inputmode="numeric" pattern="[0-9]{5,24}" name="bankNumber" value="'+esc(number)+'"></label>'+
    '<label>Nama pemilik rekening<input required maxlength="70" name="bankHolder" value="'+esc(holder)+'"></label>';
}
const zones={7:"WIB",8:"WITA",9:"WIT"};
function hoursEditor(){
  const h=u.hours||{};
  return form("hours",'<p>Jadwal berlaku setiap hari. Jam tutup yang lebih awal berarti tutup keesokan hari. Tombol jeda selalu menghentikan pesanan baru.</p>'+
    '<label>Jam buka<input type="time" name="start" required value="'+esc(h.start||"")+'"></label>'+
    '<label>Jam tutup<input type="time" name="end" required value="'+esc(h.end||"")+'"></label>'+
    '<label>Zona waktu<select name="zone">'+Object.entries(zones).map(([i,z])=>'<option value="'+i+'" '+(+i===h.zone?'selected':'')+'>'+z+'</option>').join("")+'</select></label>',"Simpan jadwal","home")+
    (u.hours?B("Hapus jadwal dan jeda dapur",()=>api("hours",{manual:true},"home"),"link"):"");
}
const lanes=["Pesanan baru","Sedang dimasak","Siap dijemput","Dalam perjalanan"];
const kitchenOrders=lane=>orders.filter(o=>o.owner===id&&o.food&&!o.cancel&&o.times.length<6&&Math.min(3,o.times.length-1)===lane);
function kitchenDashboard(){
  const h=u.hours,menu=products.filter(p=>!p.deleted&&p.owner===id&&p.food);
  const status=!u.shop?"Belum diatur":needsSetup()?"Lengkapi data":!u.foodOpen?"Dijeda":u.accepting?"Buka":"Di luar jam buka";
  const sales=completed().filter(o=>o.owner===id&&o.times[5]>=dayStart(0));
  const schedule=h?h.start+" – "+h.end+" "+zones[h.zone]:"Buka dan tutup manual";
  const action=!u.shop?go("Daftarkan dapur","seller","primary"):needsSetup()?go("Lengkapi lokasi & rekening","dispatch","primary"):
    u.review&&u.review!=="approved"?verificationGate():
    !menu.length?go("Tambah menu pertama","newDish","primary"):
    B(u.foodOpen?"Jeda pesanan baru":h?"Aktifkan jadwal":"Buka dapur",()=>api("kitchen",{open:!u.foodOpen},"home"),"primary");
  el("sellerTools",'<div class="deskTitle"><h2>Dapur PasarFood</h2></div><div class="storeLayout"><div>'+
    '<section class="foodHero"><div><b>'+status+'</b><h2>'+esc(u.shop||"Dapur saya")+'</h2>'+schedule+'</div><img alt="" src="rose-3.webp"></section>'+
    '<div class="counts">'+go(I("utensils")+'<span>Menu tersedia<b>'+menu.filter(p=>p.stock>0).length+'</b></span>',"seller")+
    go(I("receipt")+'<span>Penjualan hari ini<b>'+sumOrders(sales,netSale)+'</b></span>',"orders")+'</div>'+
    '<h3>Antrean dapur</h3><div class="menuGroup">'+lanes.map((label,i)=>accountRow(["receipt-text","cooking-pot","bike","route"][i],label,kitchenOrders(i).length+" pesanan",()=>show("lane",i))).join("")+'</div></div>'+
    '<div class="storeLinks">'+action+(u.shop?dashboardRow("clock","Jam buka dapur","hours")+
    dashboardRow("book-open","Menu, porsi & diskon","seller")+dashboardRow("map-pin","Lokasi & pembayaran","dispatch")+
    dashboardRow("clipboard-list","Semua pesanan","orders")+dashboardRow("star","Ulasan pelanggan","shopReviews"):"")+'</div></div>');
}
