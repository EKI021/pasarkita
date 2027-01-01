function serviceTiles(){
  const car='<svg viewBox="0 0 68 52" width="64" height="50" aria-hidden="true"><ellipse cx="34" cy="45" rx="29" ry="4" fill="#92254a" opacity=".14"/><path d="M10 23l7-13q2-4 8-4h18q6 0 8 4l7 13" fill="#a92752"/><path d="M16 21l5-10h26l5 10z" fill="#fff7e8"/><path d="M25 11h8l-7 10h-8z" fill="#f5d3c3"/><g fill="#512536"><rect x="9" y="32" width="10" height="14" rx="4"/><rect x="49" y="32" width="10" height="14" rx="4"/></g><rect x="6" y="20" width="56" height="20" rx="8" fill="#cf3566"/><g fill="#ffedca"><circle cx="16" cy="29" r="4"/><circle cx="52" cy="29" r="4"/></g><path d="M27 31q7 6 14 0" stroke="white" stroke-width="3" stroke-linecap="round" fill="none"/></svg>';
  return '<div class="serviceTiles">'+foodHome()+B('<span class="rideIcon">'+car+'</span><span><strong>Travel<em>Kita</em></strong><small>'+
    (u.travel?.trip?"Lanjutkan perjalanan":"Pesan mobil")+'</small></span>'+I("arrow-right"),()=>api(undefined,{},"travel"),"foodEntry rideEntry")+'</div>';
}
function travelScreen(){
  const driver=u.category==="travelDriver"||u.category==="courier"&&u.travel?.trip?.driver===id;
  if(!driver&&u.category!=="buyer")return "<p>Masuk dengan akun pembeli untuk memesan mobil.</p>";
  const {trip,offers=[],history=[],occupied}=u.travel||{};
  const action=(r,op,label,question,cls="primary")=>B(label,()=>{
    if(!question||confirm(question))api("travel",{op,tripId:r.id,car:op==="accept"},"travel");
  },cls);
  const route=r=>'<div class="rideRoute"><strong>'+esc(r.origin)+'</strong><strong>'+esc(r.destination)+'</strong></div><b>'+rp(r.price)+' · Tunai</b>'+
    (r.meters?'<small>'+(r.seconds?Math.ceil(r.seconds/60)+' menit · ':'Jarak lurus ')+(r.meters/1000).toLocaleString("id-ID",{maximumFractionDigits:2})+' km</small>':'');
  const states={open:"Mencari pengemudi",assigned:"Menuju titik jemput",arrived:"Pengemudi tiba",riding:"Dalam perjalanan",done:"Selesai",cancelled:"Dibatalkan",expired:"Belum mendapat pengemudi"};
  function timeline(r){
    const steps=["open","assigned","arrived","riding","done"];
    const index=steps.indexOf(r.state);
    const times={open:r.created,...r.progress};
    if(index<0){
      steps.splice(1,4,...steps.slice(1).filter(k=>times[k]),r.state);
      if(r.state==="expired")times.expired=r.created+900000;
    }
    return '<ol class="rideSteps">'+steps.map((k,i)=>'<li class="'+(k===r.state?"current":i<index||times[k]?"passed":"")+'">'+
      esc(states[k])+(times[k]?'<small>'+when(times[k])+'</small>':"")+'</li>').join("")+'</ol>';
  }
  if(trip){
    const r=trip;
    const phone=/^\+?[0-9]{8,16}$/.test(r.phone||"")?'<a class="mapLink" href="tel:'+r.phone+'">Telepon pengemudi</a>':"";
    return '<section class="rideBox"><small>TravelKita #'+r.id+'</small><h3>'+states[r.state]+'</h3>'+(r.state==="open"?'<div class="rideSearch" role="status">Menunggu pengemudi sampai '+new Date(r.created+900000).toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit"})+'</div>':"")+route(r)+
      (r.driver!=null?'<p>'+esc(r.name)+' · '+esc(r.vehicle)+' · '+esc(r.plate)+'</p>'+phone:'<p>Permintaan berlaku 15 menit. Anda bisa kembali ke beranda sambil menunggu.</p>')+
      (r.driver!=null?gpsCard(r.id,driver,true,r.state!=="riding"):"")+timeline(r)+(!driver&&r.state==="assigned"?"<p>Tunggu di titik jemput. Periksa pelat sebelum naik.</p>":"")+
      maps(r.start,"Titik jemput")+maps(r.finish,"Tujuan")+
      (driver&&r.state==="assigned"?action(r,"arrive","Saya sudah tiba"):"")+
      (r.state==="arrived"?(driver?"<p>Menunggu konfirmasi penumpang.</p>":action(r,"board","Saya sudah naik","Nama pengemudi, mobil, dan pelat sudah sesuai?")):"")+
      (r.state==="riding"?(driver?action(r,"finish","Selesaikan perjalanan","Sudah sampai dan menerima pembayaran tunai?"):"<p>Bayar tunai kepada pengemudi saat tiba.</p>"):action(r,"cancel","Batalkan perjalanan","Batalkan perjalanan ini?","link"))+
      B("Perbarui status",()=>api(undefined,{},"travel"),"soft")+'</section>';
  }
  const past=history.length?'<details class="ridePast"><summary>Riwayat perjalanan · '+states[history[0].state]+'</summary>'+history.map(r=>'<section class="rideBox">'+'#'+r.id+' · '+states[r.state]+' · '+when(r.created)+route(r)+timeline(r)+'</section>').join("")+'</details>':"";
  if(driver){
    if(u.review!=="approved")return '<p>TravelKita memerlukan persetujuan verifikasi mitra.</p>'+go("Verifikasi mitra","partner","primary")+past;
    if(!u.vehicle||!u.plate||!u.phone)return "<p>Lengkapi data mobil, pelat dan nomor telepon Anda.</p>"+go("Atur mobil TravelKita","driverSettings","primary")+past;
    if(!u.online)return B("Aktifkan status online",()=>api("availability",{online:true},"travel"),"primary")+past;
    if(occupied)return "<p>Selesaikan pengiriman barang terlebih dahulu.</p>"+past;
    return '<h3>Tawaran perjalanan</h3><p>'+esc(u.vehicle)+' · '+esc(u.plate)+'</p>'+go("Ubah kendaraan","driverSettings","link")+
      (offers.map(r=>'<section class="rideBox">'+route(r)+action(r,"accept","Ambil penjemputan","Saya menggunakan mobil yang tertera, memiliki izin mengemudi yang berlaku, dan setuju dengan ongkos ini. Nama, nomor telepon dan data mobil dibagikan ke penumpang.")+'</section>').join("")||"<p>Belum ada tawaran perjalanan.</p>")+past;
  }
  const place=(name,label)=>'<div class="ridePlace"><label>'+label+'<input type="search" autocomplete="off" maxlength="160" placeholder="Cari jalan, desa, atau tempat" id="'+name+'"></label>'+
    '<div class="rideChoices"></div></div>';
  return (history.length?'<div class="rideLast">Perjalanan #'+history[0].id+' · '+states[history[0].state]+' '+B("Lihat progres",()=>{const box=$("panel").querySelector(".ridePast");box.open=true;box.scrollIntoView()},"link")+'</div>':"")+'<section id="planner">'+place("rideFrom","Jemput di")+place("rideTo","Antar ke")+
    '<div class="rideTools">'+B(I("locate-fixed")+" GPS saya",()=>$("rideMap")?.useGps(),"link")+
    '<span id="rideHint">Ketuk peta untuk memilih titik jemput</span></div>'+
    '<div id="rideMap"></div><div id="estimate" aria-live="polite">Pilih dua alamat untuk melihat tarif dan waktu tempuh.</div>'+
    '<div id="rideBook"></div><small>Pusat wilayah © <a href="https://www.geonames.org/" target="_blank" rel="noopener">GeoNames</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. Alamat jalan melalui Photon. Koordinat dikirim ke penyedia rute, termasuk routing.openstreetmap.de jika layanan utama terganggu. Bayar tunai saat tiba.</small></section>'+past;
}
function bindRideMap(){
  const el=$("rideMap"),info=$("estimate"),book=$("rideBook"),inputs=[$("rideFrom"),$("rideTo")];
  const map=L.map(el,{scrollWheelZoom:false,preferCanvas:true}).setView([-2.5,118],4);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
  const pins=[],markers=[];
  let selected=0,revision=0,line,timer,expiry;
  const observer=new MutationObserver(()=>{
    if(!el.isConnected){observer.disconnect();clearTimeout(timer);clearTimeout(expiry);map.remove()}
  });
  observer.observe($("panel"),{childList:true});
  const focus=i=>{
    selected=i;
    inputs.forEach((input,j)=>input.parentNode.parentNode.classList.toggle("picking",i===j));
    $("rideHint").textContent="Ketuk peta untuk "+(i?"tujuan":"titik jemput");
  };
  focus(0);
  const pending=()=>{
    book.innerHTML=B("Pesan TravelKita",()=>{
      const i=pins[0]?1:0;
      inputs[i].focus();
      info.textContent="Pilih hasil pencarian, GPS, atau pin peta untuk "+(i?"tujuan.":"penjemputan.");
    },"primary");
  };
  pending();
  const reset=()=>{
    revision++;clearTimeout(timer);clearTimeout(expiry);
    if(line)line.remove();
    pending();info.textContent="Pilih hasil pencarian atau ketuk peta. Periksa kedua pin sebelum memesan.";
    inputs.forEach(input=>input.parentNode.nextElementSibling.replaceChildren());
  };
  async function get(data){
    const r=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json","X-Pasar":"1"},body:JSON.stringify({action:"travel",...data})});
    const d=await r.json();
    if(!r.ok)throw Error(d.error||"Periksa koneksi dan coba lagi.");
    return d;
  }
  async function estimate(){
    map.fitBounds(L.latLngBounds(markers.map(m=>m.getLatLng())),{padding:[36,36],maxZoom:17});
    const rev=++revision;
    book.innerHTML='<button disabled class="primary">Menghitung tarif…</button>';info.textContent="Menghitung rute mobil…";
    try{
      const d=await get({op:"route",origin:inputs[0].value,destination:inputs[1].value,start:pins[0],finish:pins[1]});
      if(rev!==revision||!el.isConnected)return;
      if(line)line.remove();
      line=L.polyline(d.path,{color:"#bd2354",weight:5,opacity:.92}).addTo(map);
      map.fitBounds(line.getBounds().extend(markers[0].getLatLng()).extend(markers[1].getLatLng()),{padding:[28,28],maxZoom:17});
      const minutes=Math.ceil(d.seconds/60),arrival=new Date(Date.now()+d.seconds*1000).toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit"});
      info.innerHTML='<div class="rideFare"><strong>'+rp(d.price)+'</strong><b>Tunai</b></div><strong>'+
        (d.meters/1000).toLocaleString("id-ID",{maximumFractionDigits:2})+' km · ±'+minutes+' menit</strong><br>Perkiraan tiba '+arrival+' jika berangkat sekarang'+
        '<small>'+ (d.traffic?"TomTom · Memperhitungkan lalu lintas"+(d.delay?" · keterlambatan ±"+Math.ceil(d.delay/60)+" menit":""):"OSRM · Estimasi tanpa lalu lintas langsung")+
        '</small><small>'+(d.holiday?"Tarif khusus · ":"")+rp(d.rate)+"/2 km × "+d.units+" · Dibulatkan ke atas"+'</small>';
      book.innerHTML=form("travel",'<input type="hidden" name="op" value="request"><input type="hidden" name="quoteId" value="'+d.quoteId+'">',"Pesan TravelKita · "+rp(d.price),"travel");
      expiry=setTimeout(()=>{if(rev===revision)retry("Tarif kedaluwarsa.")},180000);
    }catch(e){if(rev===revision&&el.isConnected)retry(e.message)}
  }
  el.retryQuote=()=>retry("Tarif perlu diperbarui.");
  function retry(message){
    info.textContent=message;
    book.innerHTML=B("Hitung ulang rute",estimate,"primary");
  }
  function choose(i,pin,label){
    if(!el.isConnected)return;
    reset();pins[i]=pin;
    inputs[i].value=label||("Pin "+(i?"tujuan":"jemput")+" di peta");
    inputs[i].setAttribute("aria-description","Titik dipilih");
    const ll=pin.split(",").map(Number);
    markers[i]?.remove();
    markers[i]=L.marker(ll,{draggable:true,icon:L.divIcon({className:"ridePin pin"+i,html:i?"B":"A",iconSize:[28,28]})}).addTo(map);
    markers[i].on("dragend",e=>pick(i,e.target.getLatLng()));
    if(pins[0]&&pins[1])estimate();
    else{map.setView(ll,16);focus(1-i)}
  }
  const pick=(i,ll)=>choose(i,ll.lat.toFixed(6)+","+ll.lng.toFixed(6));
  el.useGps=()=>{
    const i=selected,rev=revision;
    gps(pin=>{if(rev===revision)choose(i,pin)});
  };
  map.on("click",e=>pick(selected,e.latlng));
  inputs.forEach((input,i)=>{
    input.onfocus=()=>{focus(i);if(!pins[i]&&input.value.trim().length>=3)input.oninput()};
    input.oninput=()=>{
      reset();input.removeAttribute("aria-description");focus(i);markers[i]?.remove();pins[i]=null;
      const text=input.value.trim(),rev=revision,list=input.parentNode.nextElementSibling;
      if(text.length<3)return;
      timer=setTimeout(async()=>{
        const pin=fromMaps(text);
        if(pin)return choose(i,pin);
        list.textContent="Mencari lokasi…";
        const valid=()=>rev===revision&&el.isConnected;
        function append(items,local){
          if(!valid())return;
          for(const item of items){
            const btn=document.createElement("button");btn.type="button";
            btn.textContent=item.label+(local?" · Pusat wilayah (perkiraan)":"");
            btn.onclick=()=>choose(i,item.pin,item.label);list.append(btn);
          }
        }
        const remote=get({op:"search",input:text}).catch(()=>({items:[]}));
        const local=await travelRegions(text);
        if(!valid())return;
        if(local.length){list.replaceChildren();append(local,true)}
        const {items}=await remote;
        if(!valid())return;
        if(!local.length)list.replaceChildren();
        append(items,false);
        if(!list.children.length)list.textContent="Alamat belum ditemukan. Ketuk lokasi di peta atau gunakan GPS.";
      },550);
    };
  });
  requestAnimationFrame(()=>{if(el.isConnected)map.invalidateSize()});
}

function travelDashboard(){
  const {trip,offers=[],history=[]}=u.travel||{};
  const approved=u.review==="approved",configured=!!(u.vehicle&&u.phone&&u.plate);
  const state=trip?({assigned:"Menuju titik jemput",arrived:"Menunggu penumpang",riding:"Dalam perjalanan"})[trip.state]:null;
  const shift=approved&&configured&&!trip?B((u.online?"Online":"Offline")+"<i></i>",()=>api("availability",{online:!u.online},"home"),"shift "+(u.online?"on":"")):"";
  const next=trip?go("Buka perjalanan","travel","primary"):!approved?go("Verifikasi mitra","partner","primary"):
    !configured?go("Lengkapi data mobil","driverSettings","primary"):!u.online?B("Mulai online",()=>api("availability",{online:true},"home"),"primary"):
    go("Lihat permintaan jemput","travel","primary");
  el("sellerTools",'<div class="deskTitle"><h2>Driver TravelKita</h2>'+shift+'</div><div class="travelDesk"><section class="rideBox">'+
    '<img width="90" src="travel-car.svg" alt=""><strong>'+esc(state||(!approved?"Verifikasi diperlukan":!configured?"Daftarkan mobil":u.online?offers.length+" permintaan jemput":"Anda sedang offline"))+'</strong>'+
    (trip?'<p>'+esc(trip.origin)+' → '+esc(trip.destination)+' · '+rp(trip.price)+'</p>':configured?'<p>'+esc(u.vehicle)+' · '+esc(u.plate)+'</p>':"")+
    next+'</section><section class="rideBox"><h3>Perjalanan saya</h3>'+
    dashboardRow("map-pin","Penjemputan dan riwayat","travel")+dashboardRow("settings","Mobil dan suara","driverSettings")+dashboardRow("bell","Notifikasi","alerts")+
    (history.length?'<small>Terakhir · '+esc(history[0].destination)+' · '+(history[0].state==="done"?rp(history[0].price):"Dibatalkan")+'</small>':"")+'</section></div>');
}
function travelRatePanel(r,btn){
  return '<details class="reviewBox" id="travelPricing"><summary>Tarif TravelKita · '+rp(r.rate)+' / 2 km'+(r.holiday?" · Khusus":"")+'</summary>'+
    '<label>Tarif normal per 2 km (Rp)<input type="number" min="1" max="1000000" id="baseRide" value="'+r.base+'"></label>'+
    '<label class="reviewCheck"><input id="specialRide" type="checkbox" '+(r.special?"checked":"")+'> Gunakan tarif khusus pada tanggal berikut</label>'+
    '<label>Tarif khusus per 2 km (Rp)<input type="number" min="1" max="1000000" id="holidayRide" value="'+(r.special||"")+'"></label>'+
    '<div class="reviewTools"><label>Mulai (WIB)<input type="date" id="rideFromDate" value="'+r.from+'"></label><label>Sampai (WIB)<input type="date" id="rideToDate" value="'+r.to+'"></label></div>'+
    '<p>Kedua tanggal termasuk. Tarif normal kembali otomatis setelah tanggal akhir. Jarak dibulatkan ke atas setiap 2 km.</p>'+
    btn("Simpan tarif TravelKita","travelRates",0,String(r.version))+'</details>';
}
function readRates(version){
  const enabled=$("specialRide").checked;
  return {version,base:Number($("baseRide").value),special:enabled?Number($("holidayRide").value):null,
    from:enabled?$("rideFromDate").value:"",to:enabled?$("rideToDate").value:""};
}
