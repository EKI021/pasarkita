let checkoutDraft, orderRevision=0, polling=false;
const mapUrl = pos => "https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(pos);
const maps = (pos,label) => '<a class="mapLink" rel="noopener noreferrer" target="_blank" href="'+mapUrl(pos)+'">'+I("map-pin")+esc(label)+'</a>';
function gps(done){
  const fail=()=>alert("Lokasi tidak tersedia. Izinkan lokasi di browser atau salin koordinat dari Google Maps.");
  if(!navigator.geolocation)return fail();
  const screen=view,record=key;
  navigator.geolocation.getCurrentPosition(({coords})=>{
    if(screen===view&&record===key&&$("panel").open)done(coords.latitude.toFixed(6)+","+coords.longitude.toFixed(6));
  },fail,{enableHighAccuracy:true,timeout:15000});
}
function positionField(name,label,value=""){
  return '<div class="deliveryCard">'+field(name,label,"text",value)+
    B(I("locate-fixed")+" Gunakan GPS saat ini",()=>gps(pos=>{
      const input=document.querySelector("#panel [name="+name+"]");
      if(input){input.value=pos;input.dispatchEvent(new Event("input",{bubbles:true}))}
    }),"link")+
    '<small>Atau tempel lintang, bujur dari pin Google Maps. Pastikan titik sesuai alamat.</small></div>';
}
function pickupFields(){
  return '<p>Tentukan tempat kurir mengambil pesanan di <b>'+esc(u.shop)+'</b>.</p>'+
    '<label>Alamat toko<input name="pickupAddress" autocomplete="off" maxlength="240" placeholder="Nama tempat, jalan, kecamatan atau kota" value="'+esc(u.pickupAddress||"")+'"></label>'+
    '<div id="placeResults" class="shopLocations" aria-live="polite"></div>'+
    '<a id="shopSearch" class="mapLink" target="_blank" rel="noopener noreferrer">Cari di Google Maps ↗</a>'+
    '<div id="recentShops" class="shopLocations"></div>'+
    positionField("pickup","Titik jemput toko (wajib)",u.pickup)+
    '<div id="checkPin" role="status"></div><small>Alamat dan pin dibagikan untuk pesanan baru. Pesanan sebelumnya tetap memakai lokasi saat checkout.</small>';
}
function bindShopAddress(){
  const address=document.querySelector('#panel [name="pickupAddress"]');
  const pin=document.querySelector('#panel [name="pickup"]');
  const results=$("placeResults"), history=$("recentShops"), search=$("shopSearch");
  let timer,revision=0,sessionToken;
  function reset(){
    clearTimeout(timer);
    revision++;
    results.replaceChildren();
    search.href=mapUrl(address.value.trim()||u.shop);
  }
  function checkPin(){
    const value=fromMaps(pin.value);
    pin.setCustomValidity(pin.value&&!value?"Salin koordinat pin Google Maps atau gunakan GPS.":"");
    el("checkPin",value?maps(value,"Periksa pin di Google Maps"):pin.validationMessage);
  }
  function select(addressText,coords){
    address.value=addressText;
    pin.value=coords;
    sessionToken=null;
    reset();
    checkPin();
  }
  function option(parent,text,fn){
    const btn=document.createElement("button");
    btn.type="button";
    btn.textContent=text;
    btn.onclick=fn;
    parent.append(btn);
  }
  if(u.pickupHistory?.length){
    history.innerHTML="<small>Alamat terakhir · pilih untuk mengisi kembali</small>";
    for(const item of u.pickupHistory)
      option(history,(item.address||"Pin toko")+" · "+item.pin,()=>select(item.address,item.pin));
  }
  async function lookup(params){
    if(!results.isConnected)return;
    const current=++revision;
    sessionToken??=crypto.randomUUID();
    results.textContent="Mencari di Google Maps…";
    try{
      const response=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json","X-Pasar":"1"},
        body:JSON.stringify({action:"places",sessionToken,...params})});
      const data=await response.json();
      if(!results.isConnected||current!==revision)return;
      if(!response.ok)throw Error(data.error);
      if(params.placeId)return select(data.address,data.pin);
      results.textContent=data.items.length?"":"Lokasi belum ditemukan. Coba tambahkan kota.";
      for(const item of data.items)option(results,item.label,()=>lookup({placeId:item.placeId}));
      const attribution=document.createElement("small");
      attribution.textContent="Google Maps";
      results.append(attribution);
    }catch(e){
      if(current===revision)results.textContent=e.message||"Gunakan GPS atau salin koordinat.";
    }
  }
  address.oninput=()=>{
    reset();
    if(pin.value){
      const old=pin.value;
      pin.value="";
      checkPin();
      option($("checkPin"),"Tetap gunakan pin sebelumnya · "+old,()=>select(address.value,old));
    }
    const input=address.value.trim();
    if(providers.places&&input.length>=3)timer=setTimeout(()=>lookup({input}),400);
  };
  bindRegions(address,pin);
  pin.placeholder="Koordinat atau tautan Google Maps lengkap";
  pin.oninput=()=>{reset();checkPin()};
  reset();
  checkPin();
}
function pickupStatus(){
  return '<div class="'+(u.pickup?"tip":"warn")+'"><b>'+(u.pickup?"Titik jemput tersimpan":"Pembeli belum bisa checkout")+'</b><br>'+
    (u.pickup?esc(u.pickupAddress||u.pickup):"Simpan titik GPS toko untuk menghitung ongkir.")+
    '<br>'+go(u.pickup?"Ubah titik jemput toko":"Atur titik jemput toko","pickup","link")+'</div>';
}
function merchantSettings(){
  return form("dispatch",pickupFields()+
    '<h3>Pembayaran toko</h3><p>COD selalu tersedia. Untuk metode lain, isi data penerima dan periksa mutasi sebelum mengemas.</p>'+
    bankFields()+
    (u.qris?'<img class="qrPay" alt="QRIS toko" src="/moments/'+u.qris+'"><label>Hapus QRIS<input type="checkbox" name="removeQR"></label>':"")+
    '<label>QRIS statis resmi toko • opsional<input type="file" name="img" accept="image/jpeg,image/png,image/webp"></label>'+
    '<small>Unggah hanya QRIS merchant untuk dibagikan ke pembeli. Jangan unggah data rahasia.</small>',"Simpan pengaturan","seller");
}
const distanceLabel=m=>m==null?"Tanpa data jarak":m+" m · garis lurus";
let placingOrder=false;
async function placeOrder(){
  if(placingOrder||!checkoutDraft)return;
  placingOrder=true;
  try{
    const {rows,...payload}=checkoutDraft;
    await api("checkout",payload,"orders");
  }finally{placingOrder=false}
}
function checkoutDetails(){
  const {rows}=checkoutDraft;
  return maps(checkoutDraft.destination,"Cek tujuan di Google Maps")+
    (checkoutDraft.kitchenNote?"<p>Catatan dapur · "+esc(checkoutDraft.kitchenNote)+"</p>":"")+
    "<p><b>"+esc(checkoutDraft.recipient)+"</b><br>"+esc(checkoutDraft.address)+"</p>"+rows.map(r=>'<section class="deliveryCard"><b>'+esc(r.shop)+'</b><small>'+distanceLabel(r.meters)+'</small>'+
      '<div>Produk · '+rp(r.total-r.fee)+'</div><div>Ongkir · '+rp(r.fee)+'</div><strong>'+rp(r.total)+'</strong></section>').join("")+
    '<div class="box">Total '+esc(checkoutDraft.method)+' · <b>'+rp(rows.reduce((v,r)=>v+r.total,0))+'</b></div>'+
    (checkoutDraft.method==="COD"?"Bayar ke kurir saat diterima.":checkoutDraft.method.endsWith("Xendit")?"Simulasi Xendit per toko. Buka detail pesanan untuk membayar.":"Bayar per toko melalui detail pesanan setelah dibuat. Penjual memeriksa pembayaran secara manual.")+
    B("Buat pesanan",placeOrder,"primary")+go("Ubah tujuan atau pembayaran",checkoutDraft.basket==="food"?"foodCheckout":"checkout");
}
function orderStatus(o){
  if(o.offer)return "Tersedia untuk dijemput";
  if(o.cancel)return "Dibatalkan";
  if(o.handoff&&o.times.length===5)return "Selesai diantar · Menunggu konfirmasi pembeli";
  if(o.payment==="pending")return "Menunggu pembayaran uji";
  if(o.payment==="refundPending")return "Pengembalian dana ditinjau";
  if(o.payment==="waiting")return "Menunggu pembayaran";
  if(o.payment==="checking")return "Periksa pembayaran";
  if(o.food&&o.times.length===2)return "Sedang dimasak";
  if(o.times.length===4&&o.courier==null)return "Perlu kurir";
  if(o.times.length===3)return o.courier==null?"Mencari kurir":"Kurir menuju toko";
  return statusList[o.times.length-1];
}
function courierSummary(){
  const done=orders.filter(x=>x.courier===id&&x.times.length===6);
  const sum=list=>rp(list.reduce((v,x)=>v+(x.fee||0),0));
  return '<section class="deliveryCard"><small>'+done.length+' pengantaran selesai</small><strong>Ongkir '+sum(done)+'</strong>Belum diterima dari toko · '+sum(done.filter(x=>x.method!=="COD"&&!x.funded&&!x.settledAt))+'</section>';
}
function settlement(o){
  if(!o.fee||o.cancel||o.times.length!==6||o.buyer===id)return "";
  if(o.funded)return '<p>Ongkir '+(o.settledAt?"telah dicairkan":"dikelola PasarKita")+'. Jangan bayar ulang.</p>';
  const cod=o.method==="COD", amount=cod?o.total-o.fee:o.fee;
  const receiver=(cod?o.owner:o.courier)===id;
  return '<section class="deliveryCard"><strong>'+(cod?"Setoran kurir ke toko":"Ongkir toko ke kurir")+' · '+rp(amount)+'</strong>'+
    (o.settledAt?"Diterima "+when(o.settledAt):"Serahkan dana langsung. PasarKita hanya mencatat konfirmasi."+
    (receiver?B("Konfirmasi penerimaan",()=>{if(confirm("Sudah menerima "+rp(amount)+"?"))api("settle",{id:o.id},"track",o.id)},"primary"):""))+'</section>';
}
function orderList(subset){
  const list=subset??(u.category==="courier"?[...offers(),...orders.filter(o=>!o.offer)]:orders);
  return list.map(o=>'<section class="deliveryCard"><small>'+(o.food?"Pasar Food · ":"")+'#PK'+o.id+' · '+esc(o.shop||network.people[o.owner]?.shop||"Toko")+'</small><strong>'+orderStatus(o)+'</strong>'+
    (o.offer?esc(o.method)+" · "+distanceLabel(o.meters)+" · Ongkir "+rp(o.fee||0)+
       (o.away!=null?"<small>Ke toko sekitar "+distanceLabel(o.away)+"</small>":"")+
       B("Lewati",()=>api("decline",{id:o.id},"orders"),"link")+B("Ambil tugas",()=>api("claim",{id:o.id},"track",o.id),"primary"):
       '<span>'+esc(o.items[0].name)+' · '+rp(o.total)+'</span>'+
       (o.messages.length?'<small>Pesan terakhir dari '+esc(o.messages.at(-1).name)+'</small>':"")+
       B("Lihat pesanan →",()=>show("track",o.id),"link")+B(I("message-circle")+" Chat pesanan",()=>show("orderChat",o.id),"stockBtn"))+'</section>').join("")||
       '<div class="box">'+(u.category==="courier"?"Belum ada permintaan jemput.":"Belum ada pesanan.")+'</div>';
}
function paymentUI(o){
  if(o.invoice){
    if(o.cancel)return o.payment==="refunded"?"Pengembalian dana uji tercatat.":o.payment==="rejected"?"Penerbitan tagihan ditolak. Stok dikembalikan.":"Tagihan uji kedaluwarsa.";
    if(o.payment==="refundPending")return "Permintaan pengembalian dana sedang diperiksa.";
    if(o.payment==="paid")return "<p>Pembayaran uji terverifikasi</p>"+(o.buyer===id&&o.times.length===1?B("Ajukan pengembalian dana",()=>{if(confirm("Hentikan pemrosesan dan ajukan refund?"))api("askRefund",{id:o.id},"track",o.id)},"link"):"");
    return '<section class="deliveryCard"><b>Tagihan uji · '+rp(o.total)+'</b><small>Batas bayar '+when(o.invoice.expires)+'</small>'+
      (o.invoice.issue?"Sedang mencocokkan tagihan. Jangan bayar ulang.":o.invoice.url?'<a target="_blank" rel="noopener noreferrer" href="'+esc(o.invoice.url)+'">Buka pembayaran uji Xendit ↗</a>':"Menunggu pembayaran atau penerbitan tagihan.")+
      B("Perbarui status",()=>api(undefined,{},"track",o.id),"primary")+"</section>";
  }
  if(o.cancel)return "";
  if(o.payment==="waiting"){
    if(id!==o.buyer)return "<p>Tunggu pembeli mengirim referensi pembayaran.</p>";
    return '<section class="deliveryCard"><b>Bayar '+rp(o.total)+' ke '+esc(o.shop)+'</b>'+
      (o.method==="QRIS"?'<a href="/moments/'+o.target+'" target="_blank" rel="noopener"><img class="qrPay" alt="QRIS toko" src="/moments/'+o.target+'"></a>':esc(o.target))+
      '<small>Periksa nama penerima dan nominal. Jangan bagikan PIN atau OTP.</small>'+
      form("pay",field("reference","Nomor referensi transaksi"),"Saya sudah membayar","track",o.id)+'</section>';
  }
  if(o.payment==="checking")return id===o.owner?'<section class="deliveryCard"><b>Referensi '+esc(o.reference)+'</b>Periksa mutasi rekening atau QRIS. Referensi saja tidak membuktikan dana masuk.'+
    B("Dana sudah masuk",()=>{if(confirm("Sudah menerima "+rp(o.total)+"?"))api("approve",{id:o.id},"track",o.id)},"primary")+
    B("Minta periksa ulang",()=>api("reject",{id:o.id},"track",o.id))+'</section>':"<p>Menunggu konfirmasi dari toko.</p>";
  return '<p>'+(o.payment==="paid"?"Pembayaran dikonfirmasi":"COD · Bayar ke kurir saat diterima")+'</p>';
}
function messageBody(value){
  const pos=value.match(/^Lokasi GPS: (-?\d+\.\d+,-?\d+\.\d+)$/);
  if(pos)return maps(pos[1],"Buka lokasi di Google Maps");
  const tel=value.match(/^Telepon: (\+?\d{8,15})$/);
  return tel?'<a class="mapLink" href="tel:'+tel[1]+'">'+I("phone")+" Telepon "+tel[1]+"</a>":esc(value);
}
function shareTools(dm,k){
  const send=text=>dm?api("social",{op:"message",peer:k,text},"dm",k):api("chat",{id:k,text},"orderChat",k);
  return '<div class="socialRow">'+B(I("map-pin")+" Bagikan GPS",()=>{
    if(confirm("Bagikan lokasi saat ini kepada peserta chat ini?"))gps(p=>send("Lokasi GPS: "+p));
  })+B(I("phone")+" Bagikan nomor",()=>{
    const phone=prompt("Nomor Anda akan terlihat dan bisa ditelepon oleh peserta chat ini.")?.replace(/[ -]/g,"");
    if(phone&&/^\+?\d{8,15}$/.test(phone))send("Telepon: "+phone);
    else if(phone)alert("Gunakan nomor 8–15 digit.");
  })+'</div>';
}
function trackInfo(o){
  const members=[[o.owner,"Toko"],[o.buyer,"Pembeli"],[o.courier,"Kurir"]].filter(([i])=>i!=null&&i!==id);
  return '<section class="deliveryCard"><strong>'+orderStatus(o)+'</strong>'+(o.recipient?'<b>Penerima · '+esc(o.recipient)+'</b>':'')+esc(o.address)+
    '<div>'+o.method+' · '+rp(o.total)+'</div><small>Termasuk ongkir '+rp(o.fee||0)+' · '+distanceLabel(o.meters)+'</small>'+
    (o.pickupAddress?"<span>Jemput di "+esc(o.pickupAddress)+"</span>":"")+
    (o.pickup?mapPreview(o.pickup,"Titik jemput")+mapPreview(o.destination,"Tujuan")+
    '<a class="mapLink" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&origin='+encodeURIComponent(o.pickup)+'&destination='+encodeURIComponent(o.destination)+'">Lihat rute di Google Maps ↗</a>':"")+'</section>'+
    (o.food?'<div class="kitchen"><b>Pasar Food · Persiapan '+o.prep+' menit</b>'+(o.kitchenNote?'<p>Catatan dapur · '+esc(o.kitchenNote)+'</p>':'')+'</div>':'')+
    paymentUI(o)+settlement(o)+(o.cancel?"":members.map(([i,label])=>B("Chat "+label+" · "+nick(i),()=>show("dm",i),"link")).join(" "));
}
async function refreshOrders(){
  if(polling||id==null||!network)return;
  const revision=orderRevision;
  polling=true;
  try{
    const r=await fetch("/api",{method:"POST",headers:{"X-Pasar":"1","Content-Type":"application/json"},body:"{}"});
    if(!r.ok)return;
    const d=await r.json();
    if(revision!==orderRevision)return;
    if(d.id!==id){panels.clear();location.reload();return}
    const changed=JSON.stringify(d.orders)!==JSON.stringify(orders);
    const dmChanged=JSON.stringify(d.community.messages)!==JSON.stringify(network.messages);
    const supportChanged=JSON.stringify(d.community.support)!==JSON.stringify(network.support);
    const text=receiveNotices(d);
    const catalogChanged=JSON.stringify(d.products)!==JSON.stringify(products)||
      JSON.stringify(d.community.people)!==JSON.stringify(network.people);
    if(!text&&!changed&&!dmChanged&&!supportChanged&&!catalogChanged&&u.accepting===d.u.accepting&&u.online===d.u.online&&u.sound===d.u.sound)return;
    u=d.u;orders=d.orders;network=d.community;products=d.products;
    render();
    const panel=$("panel");
    if(!panel.open){if(text)note(text);return}
    if(view==="directory")listShops();
    if(!panels.dirty()&&["cart","foodCart","detail","fav","profile","food","lane","orders","track","alerts","dm","seller","orderChat","inbox","support"].includes(view)&&!panel.querySelector("input:focus,textarea:focus,details.reviews[open],#proofBox img")&&
       ![...panel.querySelectorAll("input,textarea")].some(x=>x.type!=="hidden"&&x.value)){
      const scroll=panel.scrollTop;
      show(view,key);
      if(view!=="dm")panel.scrollTop=scroll;
    }
    if(text&&$("orderNotice"))$("orderNotice").textContent=text;
  }catch{}finally{polling=false}
}
function mapPreview(pos,label){
  const [y,x]=pos.split(",").map(Number);
  const box=[x-.008,y-.005,x+.008,y+.005].join(",");
  const src="https://www.openstreetmap.org/export/embed.html?bbox="+encodeURIComponent(box)+"&layer=mapnik&marker="+encodeURIComponent(pos);
  return '<details class="mapPreview"><summary>'+esc(label)+' · Lihat peta</summary><iframe title="'+esc(label)+'" loading="lazy" referrerpolicy="no-referrer" data-src="'+src+'"></iframe>'+maps(pos,"Buka Google Maps")+'</details>';
}
document.addEventListener("toggle",event=>{
  const box=event.target;
  if(!box.open||!box.matches(".mapPreview"))return;
  const frame=box.querySelector("iframe[data-src]");
  if(frame){frame.src=frame.dataset.src;frame.removeAttribute("data-src")}
},true);

function inbox(){
  const peers=new Map();
  for(const m of network.messages)peers.set(m.from===id?m.to:m.from,m);
  const rows=[...peers].map(([peer,m])=>({title:nick(peer),m,open:()=>show("dm",peer)}));
  for(const order of orders.filter(o=>!o.offer&&(!o.cancel||o.messages.length))){
    rows.push({title:"#PK"+order.id+" · "+esc(order.shop||"Pesanan"),m:order.messages.at(-1),
      open:()=>show("orderChat",order.id)});
  }
  return '<div class="chatLinks">'+go(I("store")+"Chat dengan toko","stores")+
    go(I("truck")+"Chat dengan kurir","drivers")+go(I("headphones")+"Bantuan aplikasi · Chat CS","support")+
    '</div><h3>Percakapan</h3>'+go(I("users")+" Mulai pesan pribadi","friends","link")+
    (rows.sort((a,b)=>(b.m?.time||0)-(a.m?.time||0)).map(({title,m,open})=>
      B(I("message-circle")+'<span><b>'+title+'</b><small>'+esc(m?.text||"Buka chat pesanan")+'</small></span>',open,"inboxRow")).join("")||"<p>Belum ada percakapan.</p>");
}
function orderChat(o){
  return go("Kotak pesan","inbox","link")+B("Lihat pesanan",()=>show("track",o.id),"link")+
    '<p>Pesan dapat dilihat pembeli, toko, dan kurir yang ditugaskan.</p><div id="messages">'+
    o.messages.map(m=>'<div class="bubble '+(m.from===id?"mine":"")+'"><b>'+esc(m.name)+'</b><br>'+messageBody(m.text)+'<br><small>'+when(m.time)+'</small></div>').join("")+
    '</div>'+(o.cancel?"":shareTools(false,o.id)+form("chat",'<input required name="text" maxlength="500" aria-label="Pesan" placeholder="Tulis pesan…">',"Kirim","orderChat",o.id));
}
async function showProof(orderId){
  const box=$("proofBox");
  box.textContent="Memuat foto…";
  try{
    const response=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json","X-Pasar":"1"},body:JSON.stringify({action:"proof",id:orderId})});
    const data=await response.json();
    if(!response.ok)throw Error();
    const image=new Image();
    image.alt="Bukti pengantaran";
    image.src=data.img;
    box.replaceChildren(image);
  }catch{box.textContent="Foto tidak dapat dibuka. Coba lagi."}
}
function handoffUI(o){
  if(o.cancel)return "";
  if(o.handoff)return '<section class="deliveryCard"><strong>Selesai diantar</strong><span>Diterima oleh '+esc(o.handoff.recipient)+'</span><small>'+when(o.handoff.time)+'</small>'+
    (o.handoff.photo?B(I("image")+" Lihat bukti antar",()=>showProof(o.id),"link")+'<div id="proofBox"></div>':"")+'</section>';
  if(o.times.length!==5||o.courier!==id)return "";
  return form("delivered",'<label>Nama penerima sebenarnya<input name="receivedBy" maxlength="80" required></label>'+
    '<label>Foto bukti antar (opsional)<input type="file" name="img" accept="image/jpeg,image/png,image/webp"></label>'+
    '<small>Foto paket tanpa wajah atau dokumen pribadi. Hanya peserta pesanan yang dapat membukanya.</small>'+
    (o.method==="COD"?'<p>Pastikan pembayaran '+rp(o.total)+' sudah diterima.</p>':""),"Selesai diantar","track",o.id);
}
function orderReviews(o){
  if(o.cancel||o.times.length!==6)return "";
  const buyer=o.buyer===id;
  function rating(title,target,product){
    const productKey="product:"+product;
    const value=product!=null?network.threads[productKey]?.ratings.find(r=>r.author===id):o.feedback?.[target];
    if(!buyer&&!value)return "";
    const stars='<label>Nilai<select required name="stars"><option value="">Pilih bintang</option>'+
      [5,4,3,2,1].map(n=>'<option value="'+n+'">'+ "★".repeat(n)+' · '+n+'</option>').join("")+'</select></label>';
    const isItem=product!=null;
    const fields=isItem?'<input type="hidden" name="op" value="rate"><input type="hidden" name="target" value="'+productKey+'">':
      '<input type="hidden" name="target" value="'+target+'">';
    return '<details class="reviews"><summary>'+title+(value?' · ★ '+value.stars:"")+'</summary>'+
      (value?'<p>'+esc(value.text)+'</p>':form(isItem?"social":"review",fields+stars+
      '<label>Ulasan'+(isItem?" publik":" untuk peserta pesanan")+'<textarea required maxlength="300" name="'+(isItem?"text":"review")+'"></textarea></label>',"Kirim ulasan","track",o.id))+'</details>';
  }
  return (buyer?"<h3>Beri ulasan</h3>"+o.items.map(p=>rating("Produk · "+esc(p.name),"",p.id)).join(""):"")+
    rating("Toko · "+esc(o.shop||"Penjual"),"store")+(o.courier!=null?rating("Kurir · "+nick(o.courier),"courier"):"")+
    (o.review?"<p>Ulasan · "+esc(o.review)+"</p>":"");
}

function chatContacts(view){
  const store=view==="stores";
  const assigned=new Set(orders.filter(o=>!o.cancel&&!o.offer).map(o=>o.courier));
  const buttons=network.people.map((person,i)=>{
    if(!person||i===id||!(store?person.shop:assigned.has(i)))return "";
    return B(I("message-circle")+esc(store?person.shop:person.name),()=>show("dm",i),"inboxRow");
  }).join("");
  return go("Kembali ke Chat","inbox","link")+(buttons||(store?"<p>Belum ada toko lain.</p>":"<p>Kurir muncul setelah mengambil pesanan Anda.</p>"));
}
function supportChat(peer){
  const {agent,support=[]}=network;
  const back=go("Kembali ke Chat","inbox","link");
  if(agent&&peer==null){
    const users=[...new Set([...support].reverse().map(m=>m.customer))];
    return back+(users.map(i=>B(I("message-circle")+nick(i)+" · #"+i,()=>show("support",i),"inboxRow")).join("")||"<p>Belum ada pesan bantuan.</p>");
  }
  const customer=agent?peer:id;
  return (agent?go("Semua permintaan","support","link"):back)+
    '<p>Tim CS akan membalas di sini. Jangan kirim kata sandi, tautan reset, atau OTP.</p><div id="messages">'+
    support.filter(m=>m.customer===customer).map(m=>'<div class="bubble '+(m.agent===agent?"mine":"")+'"><b>'+
      (m.agent?"CS PasarKita":nick(customer))+'</b><br>'+esc(m.text)+'<br><small>'+when(m.time)+'</small></div>').join("")+
    '</div>'+form("social",'<input type="hidden" name="op" value="support"><input type="hidden" name="peer" value="'+customer+'">'+
      '<textarea name="text" required maxlength="500" aria-label="Pesan bantuan" placeholder="Tulis pesan…"></textarea>',"Kirim pesan","support",customer);
}
