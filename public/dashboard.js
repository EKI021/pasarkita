const completed=()=>orders.filter(o=>!o.offer&&!o.cancel&&o.times.length===6);
const dayStart=offset=>{const d=new Date();return new Date(d.getFullYear(),d.getMonth(),d.getDate()+offset).getTime()};
const sumOrders=(list,amount)=>rp(list.reduce((sum,o)=>sum+amount(o),0));
const netSale=o=>o.total-(o.fee||0);
function dashboardRow(icon,name,target){
  return go(I(icon)+"<span>"+name+"</span>"+I("chevron-right"),target,"deskRow");
}
function sellerDashboard(){
  const done=completed().filter(o=>o.owner===id);
  const pending=orders.filter(o=>o.owner===id&&!o.cancel&&o.times.length===1);
  const mine=products.filter(p=>!p.deleted&&p.owner===id&&p.stock>0&&(!p.food||p.open));
  const daily=Array.from({length:7},(_,i)=>done.filter(o=>o.times[5]>=dayStart(i-6)&&o.times[5]<dayStart(i-5)).reduce((n,o)=>n+netSale(o),0));
  const peak=Math.max(1,...daily);
  el("sellerTools",'<div class="deskTitle"><h2>Pusat Penjual</h2><small>'+esc(u.shop||u.name)+'</small></div>'+
    '<div class="storeLayout"><div><section class="shopHero"><div>Penjualan hari ini<strong>'+rp(daily[6])+'</strong></div><img alt="" src="rose-1.webp"></section>'+
    '<div class="counts">'+go(I("package")+'<span>Pesanan baru<b>'+pending.length+'</b></span>',"orders")+
    go(I("tag")+'<span>Produk aktif<b>'+mine.length+'</b></span>',"seller")+'</div></div><div class="storeLinks">'+
    (u.shop?(needsSetup()?go("Lengkapi lokasi & rekening","dispatch","primary"):go(I("plus")+" Tambah produk","add","primary"))+
    dashboardRow("boxes","Kelola stok","seller")+dashboardRow("map-pin","Alamat toko","pickup")+
    dashboardRow("truck","Pengiriman & pembayaran","dispatch")+dashboardRow("clipboard-list","Semua pesanan","orders")+
    dashboardRow("star","Ulasan pelanggan","shopReviews")+
    (!u.pickup?pickupStatus():""):go("Buka toko","seller","primary"))+'</div></div>'+
    '<section class="week"><h3>Penjualan 7 hari terakhir</h3><div>'+daily.map((v,i)=>'<span><small>'+rp(v)+'</small><i style="height:'+Math.max(2,68*v/peak)+'px"></i>'+new Date(dayStart(i-6)).toLocaleDateString("id-ID",{weekday:"short"})+'</span>').join("")+'</div></section>');
}
let driverMap,watch,position,rider,points,driverId,alertAudio;
function stopDriver(){
  if(watch!=null)navigator.geolocation.clearWatch(watch);
  driverMap?.remove();
  driverMap=watch=position=rider=points=driverId=null;
}
function offers(){
  return orders.filter(o=>o.offer).map(o=>({...o,away:position&&o.area?position.distanceTo(L.latLng(o.area.split(",").map(Number))):null}))
    .filter(o=>!u.radius||o.away==null||o.away<=u.radius*1000).sort((a,b)=>a.away-b.away);
}
function tasks(){
  const available=offers(),active=orders.filter(o=>!o.offer&&!o.cancel&&o.times.length<6);
  const first=active.find(o=>!o.handoff)||active[0];
  points.clearLayers();
  for(const o of active){
    const pickup=o.times.length<4,coord=pickup?o.pickup:o.destination;
    if(!coord||o.handoff)continue;
    const ll=coord.split(",").map(Number);
    L.circleMarker(ll,{color:"#fff",fillColor:"#c0325d",fillOpacity:1,radius:10}).bindTooltip((pickup?"Jemput":"Antar")+" #PK"+o.id).addTo(points);
  }
  if(!position&&points.getLayers().length)driverMap.fitBounds(points.getBounds(),{maxZoom:15,padding:[30,30]});
  el("driverTasks",(first?B(I("package")+" #PK"+first.id+" · "+orderStatus(first),()=>show("track",first.id),"primary"):"")+
    (u.online?(available.length?go(I("radio")+" "+available.length+" tawaran · Lihat tugas","orders","primary"):'<div class="radar">'+I("radio")+" Mencari pesanan…</div>"):"<small>Aktifkan Online untuk menerima tugas baru.</small>")+
    (u.online&&u.radius&&!position?"<small>Radius belum diterapkan. Aktifkan GPS.</small>":""));
  icons();
}
function locateDriver(){
  if(!navigator.geolocation){$("gpsNote").textContent="GPS tidak tersedia.";return}
  if(watch!=null)navigator.geolocation.clearWatch(watch);
  $("gpsNote").textContent="Mencari posisi…";
  const map=driverMap;
  let center=true;
  watch=navigator.geolocation.watchPosition(({coords})=>{
    if(map!==driverMap||watch==null)return;
    position=L.latLng(coords.latitude,coords.longitude);
    if(center)map.setView(position,16);
    center=false;
    if(!rider)rider=L.marker(position,{icon:L.icon({iconUrl:"rose-2.webp",iconSize:[56,56],iconAnchor:[28,45]})}).addTo(map);
    rider.setLatLng(position);
    $("gpsNote").textContent="GPS aktif · ±"+Math.round(coords.accuracy)+" m";
    tasks();
  },()=>{if(map===driverMap)$("gpsNote").textContent="GPS tidak tersedia. Periksa izin lokasi."},{enableHighAccuracy:true,timeout:16000,maximumAge:15000});
}
function driverDashboard(){
  if(driverId!==id||!$("driverMap")){
    stopDriver();driverId=id;
    el("sellerTools",'<div class="deskTitle" id="driverTitle"></div><div class="driverLayout"><section class="mapWrap"><div id="driverMap"></div><div id="locator"></div><small id="mapError" hidden>Peta belum termuat. Periksa koneksi.</small></section><section class="tripSheet"><div id="driverStats"></div><div id="driverTasks"></div><div id="driverLinks"></div></section></div>');
    driverMap=L.map("driverMap",{attributionControl:true}).setView([-2,118],4);
    const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(driverMap);
    tiles.on("tileerror",()=>{if($("mapError"))$("mapError").hidden=false});
    tiles.on("tileload",()=>{if($("mapError"))$("mapError").hidden=true});
    points=L.featureGroup().addTo(driverMap);
    el("locator",'<span id="gpsNote">Lokasi belum aktif</span>'+B(I("locate-fixed")+" GPS",locateDriver,"gpsBtn"));
  }
  const today=completed().filter(o=>o.courier===id&&o.times[5]>=dayStart(0));
  el("driverTitle",'<h2>Mitra Kurir</h2>'+B((u.online?"Online":"Offline")+"<i></i>",()=>{
    api("availability",{online:!u.online},"home");
  },"shift "+(u.online?"on":"")));
  el("driverStats",'<span>Pendapatan hari ini</span><strong>'+sumOrders(today,o=>o.fee||0)+'</strong>'+today.length+' pengiriman selesai');
  el("driverLinks",(u.travel?.trip?dashboardRow("map-pin","Selesaikan perjalanan lama","travel"):"")+dashboardRow("package","Tugas & riwayat","orders")+dashboardRow("wallet","Pendapatan","earnings")+dashboardRow("settings","Preferensi kurir","driverSettings"));
  if(!u.online&&watch!=null){navigator.geolocation.clearWatch(watch);watch=null;$("gpsNote").textContent="GPS dijeda";position=null;rider?.remove();rider=null}
  if(u.online&&watch==null)locateDriver();
  requestAnimationFrame(()=>driverMap?.invalidateSize());
  tasks();
}
function earnings(){
  const list=completed().filter(o=>o.courier===id);
  const ratings=list.map(o=>o.feedback?.courier).filter(Boolean);
  const fees=start=>sumOrders(list.filter(o=>o.times[5]>=start),o=>o.fee||0);
  return '<section class="deliveryCard"><b>Hari ini · '+fees(dayStart(0))+'</b>7 hari terakhir · '+fees(dayStart(-6))+'<br>Bulan ini · '+fees(dayStart(1-new Date().getDate()))+
    '<br>COD untuk disetor ke toko · '+sumOrders(list.filter(o=>o.method==="COD"&&!o.settledAt),netSale)+'</section>'+courierSummary()+
    '<h3>Ulasan pembeli</h3>'+(ratings.length?"★ "+(ratings.reduce((n,r)=>n+r.stars,0)/ratings.length).toFixed(1)+ratings.map(r=>'<p>★ '+r.stars+' · '+esc(r.text)+'</p>').join(""):"Belum dinilai");
}
function driverSettings(){
  if(u.category==="travelDriver")return form("driverSettings",
    field("vehicle","Merek, model dan warna mobil","text",u.vehicle||"")+field("plate","Pelat nomor","text",u.plate||"")+
    field("phone","Nomor telepon aktif","tel",u.phone||"")+field("region","Wilayah kerja","text",u.region||"")+
    '<input type="hidden" name="radius" value="0"><label><input type="checkbox" style="width:auto" name="sound" '+(u.sound!==false?"checked":"")+'> Suara permintaan jemput</label>',
    "Simpan data mobil","home");
  return form("driverSettings",'<label>Foto profil publik (opsional)<input type="file" accept="image/jpeg,image/png,image/webp" name="img"></label>'+[["phone","Nomor WhatsApp"],["plate","Nomor kendaraan"],["vehicle","Jenis kendaraan"],["region","Wilayah kerja"]].map(([k,l])=>'<label>'+l+'<input maxlength="80" name="'+k+'" value="'+esc(u[k]||"")+'"></label>').join("")+
    '<label>Radius jemput (km)<input type="number" min="0" max="200" name="radius" value="'+(u.radius||0)+'"></label><small>0 untuk semua area. Radius menggunakan perkiraan jarak saat GPS aktif.</small><label><input style="width:auto" type="checkbox" name="sound" '+(u.sound!==false?"checked":"")+'> Suara notifikasi</label>',"Simpan","home")+go("Bantuan kurir","support","link");
}
function arrivalUI(o){
  const n=o.times.length;
  const log=(o.atShop?"<p>Tiba di toko · "+when(o.atShop)+"</p>":"")+(o.atDoor?"<p>Tiba di tujuan · "+when(o.atDoor)+"</p>":"");
  if(o.courier!==id||o.handoff||o.cancel||!(n===3&&!o.atShop||n===5&&!o.atDoor))return log;
  return log+B(I("map-pin")+(n===3?" Tiba di toko":" Tiba di tujuan"),()=>api("arrive",{id:o.id,n},"track",o.id),"stockBtn");
}

function shopReviews(){
  const list=completed().filter(o=>o.owner===id&&o.feedback?.store);
  const summary=list.length?"★ "+(list.reduce((n,o)=>n+o.feedback.store.stars,0)/list.length).toFixed(1)+" · "+list.length+" ulasan toko":"Belum ada ulasan toko.";
  return '<div class="tip">'+summary+'</div>'+list.map(o=>B("★ "+o.feedback.store.stars+" · "+esc(o.feedback.store.text),()=>show("track",o.id),"deskRow")).join("")+
    "<h3>Ulasan produk</h3>"+(products.filter(p=>!p.deleted&&p.owner===id&&network.threads["product:"+p.id]?.ratings.length).map(p=>B(esc(p.name)+" · "+network.threads["product:"+p.id].ratings.length+" ulasan",()=>show("detail",p.id),"deskRow")).join("")||"<p>Belum ada ulasan produk.</p>");
}
