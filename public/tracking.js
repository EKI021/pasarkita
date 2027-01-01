function liveCard(o){
  if(o.offer||o.cancel||o.handoff||o.courier==null||![3,4,5].includes(o.times.length)||!o.pickup||!o.destination)return "";
  const driver=id===o.courier;
  return gpsCard(o.id,driver,false,o.times.length===3);
}
function gpsCard(job,driver,travel,pickup){
  const who=travel?"pengemudi":"kurir";
  return '<section id="tripLive" class="deliveryCard" data-travel="'+travel+'" data-order="'+job+'" data-driver="'+driver+'" data-user="'+id+'">'+
    '<b>Lokasi langsung '+who+' · '+(pickup?"Penjemputan":"Pengantaran")+'</b>'+
    (driver?'<small>'+(travel?"Penumpang":"Pembeli, toko")+' dan Team IT dapat melihat GPS dan arah Anda. Titik dikirim ke penyedia rute saat Team IT membuka rute jalan. Berbagi berhenti jika detail ditutup atau layar disembunyikan. GPS kedaluwarsa dalam 45 detik.</small><button type="button" class="primary" id="tripButton">Bagikan GPS perjalanan</button>'+
      B("SOS · Minta bantuan Team IT",()=>driverSOS(job,travel),"sosButton")+'<small>SOS tidak menghubungi layanan darurat. Jika dalam bahaya, hubungi layanan darurat setempat.</small>':"")+
    '<div id="tripState" role="status">Memeriksa lokasi…</div><div id="tripMap" hidden></div><small id="tripHint"></small>'+
    '<a class="mapLink" id="tripLink" hidden target="_blank" rel="noopener noreferrer">Buka Google Maps ↗</a></section>';
}
async function driverSOS(job,travel){
  if(!confirm("Kirim permintaan bantuan ke Team IT untuk tugas ini? SOS tidak memanggil layanan darurat."))return;
  try{
    const r=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json","X-Pasar":"1"},body:JSON.stringify({action:"sos",id:job,travel}),signal:AbortSignal.timeout(10000)});
    const data=await r.json();
    alert(r.ok&&data.sent?"SOS tercatat. Belum ada konfirmasi petugas.":data.error||"SOS belum terkonfirmasi.");
  }catch{alert("SOS belum terkonfirmasi. Hubungi layanan darurat setempat.")}
}
const liveMount=(()=>{
  let session,host,map,layer,expiry;
  function clear(){
    clearTimeout(expiry);
    map?.remove();map=layer=null;
    if(host){
      host.querySelector("#tripMap").hidden=true;
      host.querySelector("#tripLink").hidden=true;
      host.querySelector("#tripHint").textContent="";
    }
  }
  async function request(s,op,data={}){
    const r=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json","X-Pasar":"1"},
      body:JSON.stringify({action:"tracking",op,travel:s.travel,id:s.order,token:s.token,...data}),keepalive:op==="stop",signal:AbortSignal.timeout(9000)});
    const d=await r.json();
    if(!r.ok)throw Error(d.error||"Gagal memuat lokasi.");
    return d;
  }
  function stop(message="Berbagi lokasi berhenti."){
    const s=session;
    session=null;
    clear();
    if(!s)return;
    clearTimeout(s.timer);
    if(s.token)request(s,"stop").catch(()=>{});
    if(host){
      host.querySelector("#tripState").textContent=message;
      const btn=host.querySelector("#tripButton");
      if(btn)btn.textContent="Bagikan GPS perjalanan";
    }
  }
  function draw(s,d){
    const status=host.querySelector("#tripState");
    if(d.ended){stop("Pelacakan selesai.");return}
    if(!d.active){clear();status.textContent="Driver belum membagikan posisi terbaru.";return}
    const pin=d.pin.split(",").map(Number),target=d.target.split(",").map(Number);
    const label=d.pickup?(s.travel?"titik jemput":"toko"):"tujuan";
    const distance=d.meters<1000?d.meters+" m":(d.meters/1000).toLocaleString("id-ID",{maximumFractionDigits:1})+" km";
    status.textContent=d.arrived?"Driver melaporkan sudah tiba di "+label:"Jarak lurus ke "+label+" · "+distance;
    const hint=host.querySelector("#tripHint");
    hint.textContent="Pembaruan tiap ±5 detik · GPS ±"+d.accuracy+" m · Diperbarui "+new Date(Date.now()-d.age).toLocaleTimeString("id-ID")+
      (s.travel?".":" · Perkiraan kasar ±"+d.minutes+" menit dari jarak lurus pada 20 km/jam.");
    const link=host.querySelector("#tripLink");
    link.hidden=false;
    link.href="https://www.google.com/maps/"+(s.driver?"dir/?api=1&destination="+encodeURIComponent(d.target):"search/?api=1&query="+encodeURIComponent(d.pin));
    link.textContent=s.driver?"Navigasi ke "+label+" ↗":"Lihat driver di Google Maps ↗";
    clearTimeout(expiry);
    expiry=setTimeout(()=>{clear();status.textContent="Posisi sudah kedaluwarsa."},Math.max(0,45000-d.age));
    if(!window.L)return;
    const box=host.querySelector("#tripMap");
    if(!map){
      box.hidden=false;
      map=L.map(box,{scrollWheelZoom:false,preferCanvas:true});
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
      layer=L.layerGroup().addTo(map);
    }
    layer.clearLayers();
    if(d.trail?.length>1)L.polyline(d.trail.map(p=>p.split(",").map(Number)),{color:"#882446",weight:4}).addTo(layer);
    L.circle(pin,{radius:d.accuracy,color:"#bb2453",weight:1}).addTo(layer);
    for(const [p,title,color] of [[pin,"Driver","#bd2153"],[target,d.pickup?"Jemput":"Tujuan","#654235"]]){
      L.circleMarker(p,{radius:8,weight:3,color:"#fff",fillColor:color,fillOpacity:1}).bindTooltip(title,{permanent:true,direction:"top"}).addTo(layer);
    }
    map.fitBounds([pin,target],{padding:[44,44],maxZoom:17,animate:false});
  }
  async function tick(s){
    if(s!==session)return;
    if(!host?.isConnected||document.hidden||!$("panel").open)return stop();
    try{
      let d;
      if(s.driver){
        if(!navigator.geolocation)throw Error("GPS tidak tersedia. Gunakan HTTPS dan izinkan lokasi.");
        const p=await new Promise((ok,fail)=>navigator.geolocation.getCurrentPosition(ok,fail,{enableHighAccuracy:true,timeout:10000,maximumAge:3000}));
        if(session!==s||document.hidden||!host?.isConnected||!$("panel").open)return;
        if(Date.now()-p.timestamp>15000||p.coords.accuracy>200)throw Error("GPS kurang akurat. Coba lagi di tempat terbuka.");
        if(!s.token){
          const start=await request(s,"start");
          if(start.ended)return stop("Pelacakan selesai.");
          s.token=start.token;
          if(session!==s){request(s,"stop").catch(()=>{});return}
        }
        d=await request(s,"update",{pin:p.coords.latitude.toFixed(6)+","+p.coords.longitude.toFixed(6),heading:p.coords.heading,accuracy:p.coords.accuracy});
      }else d=await request(s,"read");
      if(session===s)draw(s,d);
    }catch(e){
      if(session!==s)return;
      if(s.driver)return stop(e.code===1?"Izin lokasi ditolak. Izinkan GPS di pengaturan browser.":e.code?"GPS belum tersedia. Coba lagi.":e.message+" Berbagi berhenti.");
      clear();host.querySelector("#tripState").textContent="Lokasi tidak tersedia. Mencoba lagi…";
    }
    if(session===s)s.timer=setTimeout(()=>tick(s),5000);
  }
  function mount(){
    const next=$("tripLive");
    if(!next||!$("panel").open||document.hidden){stop();host=null;return}
    if(session&&(session.travel!==(next.dataset.travel==="true")||session.order!==+next.dataset.order||session.user!==next.dataset.user))stop();
    if(host!==next)clear();
    host=next;
    const btn=$("tripButton");
    const begin=()=>{
      session={travel:host.dataset.travel==="true",order:+host.dataset.order,user:host.dataset.user,driver:!!btn};
      if(btn){btn.textContent="Berhenti berbagi";$("tripState").textContent="Mencari posisi GPS…"}
      tick(session);
    };
    if(btn){
      $("tripState").textContent=session?"Memperbarui GPS…":"Lokasi belum dibagikan.";
      btn.textContent=session?"Berhenti berbagi":"Bagikan GPS perjalanan";
      btn.onclick=()=>session?stop():begin();
    }else if(!session)begin();
  }
  document.getElementById("panel").addEventListener("close",()=>{if(!$("panel").open)stop()});
  document.addEventListener("visibilitychange",mount);
  window.addEventListener("pagehide",()=>stop());
  return mount;
})();
