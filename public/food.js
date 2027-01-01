const foodKinds=["Makanan utama","Camilan","Minuman","Dessert","Paket"];
function foodCount(){
  return Object.values(u.foodCart||{}).reduce((a,b)=>a+b,0);
}
function foodHome(){
  const stores=new Set(products.filter(p=>!p.deleted&&p.food&&p.open&&p.stock).map(p=>p.owner));
  return B('<span class="foodIcon">'+I("utensils")+'</span><span><strong>Pasar <em>Food</em></strong><small>'+
    (stores.size?stores.size+" restoran siap menerima pesanan":"Jelajahi menu siap antar")+'</small></span>'+I("arrow-right"),()=>api(undefined,{},"food"),"foodEntry");
}
function kitchenTools(){
  if(!u.shop)return go("Buka toko untuk mulai menjual","seller","primary");
  return '<section class="kitchen"><strong>Pasar Food</strong><p>'+
    (!u.pickup?"Simpan lokasi jemput dan metode pembayaran terlebih dahulu.":u.foodOpen?"Restoran buka · "+products.filter(p=>!p.deleted&&p.food&&p.owner===id).length+" menu":"Aktifkan layanan makanan untuk toko ini.")+'</p>'+
    (!u.pickup?go("Atur titik jemput","dispatch","primary"):
    (u.foodOpen?verificationGate()||go("+ Tambah menu","newDish","primary"):"")+
    B(u.foodOpen?"Tutup sementara":u.foodOpen===false?"Buka kembali":"Aktifkan Pasar Food",()=>api("kitchen",{open:!u.foodOpen},"seller"),"link"))+'</section>';
}
function menuEditor(){
  return form("product",'<input type="hidden" name="cat" value="2">'+
    field("name","Nama menu")+'<label>Kategori menu<select name="food">'+foodKinds.map(x=>'<option>'+x+'</option>').join("")+'</select></label>'+
    '<label>Harga per porsi (Rp)<input required name="price" inputmode="numeric"></label>'+
    '<label>Porsi tersedia<input required name="stock" type="number" min="1" max="999"></label>'+
    '<label>Waktu persiapan (menit)<input required type="number" name="prep" min="1" max="180"></label>'+
    '<label>Foto menu hingga 2 MB<input required type="file" name="img" accept="image/png,image/jpeg,image/webp"></label>'+
    '<label>Deskripsi dan bahan<textarea required name="desc" maxlength="800"></textarea></label>',"Terbitkan menu","seller");
}
function foodScreen(owner){
  const list=products.filter(p=>!p.deleted&&p.food&&(owner===undefined||p.owner===owner));
  const stores=[...new Set(list.map(p=>p.owner))];
  let html='<div class="foodHead"><div>'+I("utensils")+'<h3>'+(owner===undefined?"Mau makan apa?":esc(list[0]?.shop||"Restoran"))+'</h3></div>'+
    '<small>Pesan dari satu restoran untuk setiap pengantaran.</small></div>'+
    '<div class="socialRow">'+(owner!==undefined?go("Semua restoran","food"):"")+
    B(I("refresh-cw")+" Muat ulang",()=>api(undefined,{},"food",owner))+
    (u.category==="seller"?go("Kelola restoran","seller"):"")+'</div>';
  if(!list.length)return html+'<div class="foodEmpty">'+I("soup")+'<h3>Belum ada menu</h3><p>Menu akan muncul setelah penjual menerbitkannya.</p></div>';
  if(owner!==undefined)html+='<label>Jenis menu<select id="kind"><option value="">Semua menu</option>'+
    [...new Set(list.map(p=>p.food))].map(v=>'<option>'+esc(v)+'</option>').join("")+'</select></label>';
  for(const i of stores){
    const dishes=list.filter(p=>p.owner===i);
    const ready=dishes.filter(p=>p.stock&&p.open);
    if(owner===undefined){
      html+=B('<img src="'+(ready[0]||dishes[0]).img+'" alt=""><span><strong>'+esc(dishes[0].shop)+'</strong><small>'+
        (ready.length?ready.length+" menu tersedia · "+Math.min(...ready.map(p=>p.prep))+" menit atau lebih":dishes[0].open?"Menu habis":"Tutup sementara")+
        '</small><small>Mulai '+rp(Math.min(...(ready.length?ready:dishes).map(p=>p.price)))+'</small></span>'+I("chevron-right"),()=>show("food",i),"foodTile");
    }else for(const p of dishes){
      html+='<div data-kind="'+esc(p.food)+'">'+B('<img alt="" src="'+p.img+'"><span><strong>'+esc(p.name)+'</strong><small>'+esc(p.food)+' · '+p.prep+
        ' menit</small><small>'+(!p.stock?'<b class="soldText">Stok habis</b>':p.open?p.stock+" porsi":"Tutup")+'</small><b>'+priceLabel(p)+'</b></span>'+I("chevron-right"),()=>show("detail",p.id),"foodTile")+(u.category==="buyer"&&p.stock?B("+ Keranjang",()=>api("cart",{id:p.id,delta:1},"foodCart"),"soft"):"")+'</div>';
    }
  }
  return html+(foodCount()?go("Keranjang Food · "+foodCount()+" porsi","foodCart","primary foodBag"):"");
}
document.addEventListener("change",e=>{
  if(e.target.id==="kind")document.querySelectorAll("[data-kind]").forEach(node=>node.hidden=!!e.target.value&&node.dataset.kind!==e.target.value);
});

function foodClosed(p,view,key){
  const h=p.hours;
  const reason=h?"Jam buka "+esc(h.start)+" – "+esc(h.end)+" "+zones[h.zone]:"Dapur sedang menjeda pesanan.";
  return '<div class="warn"><b>Restoran tutup sementara</b><p>'+reason+
    ' Menu bisa disimpan di keranjang. Pesan setelah restoran buka.</p>'+
    B("Cek lagi",()=>api(undefined,{},view,key),"link")+'</div>';
}
function foodActions(p){
  const qty=u.foodCart?.[p.id]||0;
  const available=p.stock>qty;
  const add=B("Tambah ke keranjang",()=>api("cart",{id:p.id,delta:1},"foodCart"),"soft");
  const buy=()=>qty?api(undefined,{},"foodCheckout"):api("cart",{id:p.id,delta:1},"foodCheckout");
  const ready=p.open&&p.stock>0&&qty<=p.stock;
  return (!p.open?foodClosed(p,"detail",p.id):"")+
    (qty?'<small>'+qty+' porsi di keranjang · Total '+foodCount()+' porsi dari restoran ini</small>':"")+
    (!p.stock?'<p>Menu habis</p>':qty>p.stock?'<p>Kurangi jumlah porsi di keranjang.</p>':"")+
    '<div class="foodActions">'+(available?add:'<button disabled>Tambah ke keranjang</button>')+
    (ready?B("Pesan sekarang",buy,"primary"):'<button disabled>Pesan sekarang</button>')+'</div>';
}
function kitchenNotice(){
  if(u.accepting)return "";
  return '<div class="warn"><b>Pesanan belum dibuka</b><p>Pembeli dapat menyimpan menu, tetapi belum bisa checkout.</p>'+
    (!u.foodOpen?B(u.hours?"Aktifkan jadwal":"Buka dapur",()=>api("kitchen",{open:true},"seller"),"primary"):"")+
    (u.hours?go("Jam buka dapur","hours","link"):"")+'</div>';
}
