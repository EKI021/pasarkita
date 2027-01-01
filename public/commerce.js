let notices=[], noticeUser, seenNotice=0;
function unlockSound(){
  if(!window.AudioContext)return;
  try{
    alertAudio??=new AudioContext();
    if(alertAudio.state==="suspended")alertAudio.resume().catch(()=>{});
  }catch{}
}
for(const event of ["click","keydown"])document.addEventListener(event,unlockSound,true);
function chime(){
  if(!alertAudio)return;
  const ctx=alertAudio;
  for(const [offset,freq] of [[0,740],[.14,988]]){
    const start=ctx.currentTime+offset, tone=ctx.createOscillator(), gain=ctx.createGain();
    tone.frequency.value=freq;
    gain.gain.setValueAtTime(.001,start);
    gain.gain.exponentialRampToValueAtTime(.11,start+.015);
    gain.gain.exponentialRampToValueAtTime(.001,start+.32);
    tone.connect(gain).connect(ctx.destination);
    tone.start(start);tone.stop(start+.33);
  }
}
function receiveNotices(d){
  const latest=d.notices||[], previous=notices[0]?.seq||0;
  const fresh=noticeUser===d.id&&latest[0]?.seq>previous;
  if(noticeUser!==d.id||d.u.sound===false)pasarVoice.stop();
  notices=latest;
  if(noticeUser!==d.id){
    noticeUser=d.id;
    seenNotice=0;
    try{seenNotice=Number(localStorage.getItem("pasar.seen."+d.id))||0}catch{}
  }
  if(fresh){
    const incoming=latest.filter(x=>x.seq>previous&&!d.u.muted?.includes(x.kind));
    if(!incoming.length)return;
    if(d.u.sound!==false){
      for(const event of [...incoming].reverse()){
        try{pasarVoice.add(announcement(event,d))}catch{chime()}
      }
    }
    for(const event of [...incoming].reverse()){
      if(!document.hidden)mobilePush.banner(event.label);
      if(d.u.pushActive&&event.device)mobilePush.fallback(event.device,d.id);
    }
    return incoming[0].label;
  }
}
function bellCount(){
  const count=notices.filter(n=>n.seq>seenNotice).length;
  return appRelease.dot()+(count?'<span class="badge noticeBadge">'+count+'</span>':"");
}
function noticePreferences(){
  const kinds=[["chat","Chat dan bantuan"],["orders",u.category==="travelDriver"?"Penjemputan TravelKita":"Pesanan dan pengiriman"],["promo","Promo dan diskon"],["driver","Tawaran tugas kurir"]];
  return '<details class="deliveryCard" id="categoryOptions"><summary>Kategori notifikasi</summary><p>Atur suara dan pemberitahuan di semua perangkat. Riwayat tetap tersedia.</p>'+
    kinds.filter(([k])=>k==="promo"?u.category==="buyer":k!=="driver"||u.category==="courier").map(([kind,label])=>{
      const on=!u.muted?.includes(kind);
      return B("<span>"+label+"</span><b>"+(on?"Aktif":"Nonaktif")+"</b>",async()=>{await api("noticePref",{kind,enabled:!on},"alerts");if($("categoryOptions"))$("categoryOptions").open=true},"marketRow");
    }).join("")+"</details>";
}
function notificationCenter(){
  const last=seenNotice;
  seenNotice=notices[0]?.seq||0;
  try{localStorage.setItem("pasar.seen."+id,seenNotice)}catch{}
  document.querySelectorAll("header .badge.noticeBadge").forEach(x=>x.remove());
  return appRelease.card()+mobilePush.settings()+noticePreferences()+'<div class="noticeTools">'+B(I("volume-2")+" Uji bunyi",()=>{
      pasarVoice.stop();
      pasarVoice.add({text:"Suara PasarKita siap. Anda akan mendengar kabar terbaru di sini."});
    })+
    B(u.sound===false?"Aktifkan suara":"Matikan suara",()=>api("sound",{enabled:u.sound===false},"alerts"))+'</div><small id="voiceHint" role="status">Ketuk Uji bunyi untuk mencoba suara Indonesia. Nama dan produk dapat terdengar oleh orang sekitar. Aplikasi harus tetap terbuka.</small>'+
    (notices.map(n=>B('<span><b>'+esc(n.label)+'</b><small>'+when(n.time)+'</small></span>'+I("chevron-right"),
      ()=>show(n.view,n.ref),"marketRow"+(n.seq>last?" unread":""))).join("")||"<p>Belum ada notifikasi.</p>");
}
function priceLabel(p){
  return rp(p.price)+(p.off?' <small>−'+p.off+'% · <del>'+rp(p.basePrice)+'</del></small>':"");
}
function discountForm(p){
  const base=p.basePrice||p.price;
  return form("discount",'<h3>'+esc(p.name)+'</h3>Harga awal '+rp(base)+
    '<label>Diskon (%)<input required id="percent" name="off" min="0" max="99" step="1" type="number" value="'+(p.off||0)+'"></label>'+
    '<small>Isi 0 untuk mengakhiri diskon.</small><p aria-live="polite">Harga pembeli <b id="previewPrice">'+rp(p.price)+'</b></p>',"Simpan diskon","seller",p.id);
}
document.addEventListener("input",({target})=>{
  if(target.id==="percent"){
    const p=products[key];
    $("previewPrice").textContent=target.validity.valid?rp(Math.max(1,Math.round((p.basePrice||p.price)*(100-target.valueAsNumber)/100))):"Periksa persentase";
  }
  if(target.id==="storeSearch")listShops();
});
let distances=null;
function listShops(){
  const query=$("storeSearch").value.trim().toLowerCase();
  const all=network.people.map((_,id)=>({id}));
  $("storeList").innerHTML=(distances||all).map(({id,meters})=>{
    const shop=network.people[id];
    if(!shop?.shop||!shop.shop.toLowerCase().includes(query))return "";
    const count=products.filter(x=>!x.deleted&&x.owner===id).length;
    return B(I("store")+'<span><b>'+esc(shop.shop)+'</b><small>'+count+' produk'+
      (meters==null?"":" · "+(meters<1000?meters+" m":(meters/1000).toLocaleString("id-ID",{maximumFractionDigits:2})+" km"))+'</small></span>'+I("chevron-right"),
      ()=>show("profile",id),"marketRow");
  }).join("")||"<p>Tidak ada toko yang cocok.</p>";
  icons();
}
function shopDirectory(){
  distances=null;
  queueMicrotask(()=>{if($("storeSearch"))listShops()});
  return '<input type="search" id="storeSearch" placeholder="Cari nama toko" aria-label="Cari nama toko">'+
    '<div class="noticeTools">'+go("Semua toko","directory")+B(I("locate-fixed")+" Terdekat · 20 km",()=>{
      const list=$("storeList");
      gps(async position=>{
        if(list!==$("storeList"))return;
        $("rangeHint").textContent="Menghitung jarak…";
        try{
          const response=await fetch("/api",{method:"POST",headers:{"X-Pasar":"1","Content-Type":"application/json"},body:JSON.stringify({action:"nearby",position})});
          const result=await response.json();
          if(list!==$("storeList"))return;
          if(!result.shops)throw Error();
          distances=result.shops;
          $("rangeHint").textContent="Radius 20 km · Jarak garis lurus ke titik jemput, diurutkan dari yang terdekat.";
          listShops();
        }catch{if(list===$("storeList"))$("rangeHint").textContent="Gagal menghitung jarak. Coba lagi."}
      });
    })+'</div><small id="rangeHint">Gunakan GPS untuk mencari toko yang sudah memasang pin lokasi.</small><div id="storeList"></div>';
}
