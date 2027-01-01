function teamShell(){
  return `<nav class="teamNav" aria-label="Dashboard Team IT">
    <button data-tab="fleet">${I("car")} Armada</button>
    <button data-tab="ops">${I("chart-column")} Operasional</button>
    <button data-tab="users">${I("users")} Akun & verifikasi</button>
    <button data-tab="rates">${I("settings")} Tarif</button>
  </nav>
  <section data-pane="fleet">
    <div class="teamHead"><div><small>PASARKITA &nbsp; / &nbsp; TEAM IT</small><h2>Monitor armada</h2>
      <span id="fleetTime"></span></div>
      <button id="reloadFleet">${I("refresh-cw")} Segarkan</button></div>
    <div id="fleetSOS"></div><div id="fleetStats"></div>
    <section class="fleetBox"><div class="fleetTools">
      <input type="search" id="fleetQuery" aria-label="Cari driver" maxlength="80" placeholder="Cari nama atau #ID driver">
      <select id="fleetService" aria-label="Layanan"><option value="">Semua layanan</option><option value="travel">TravelKita</option><option value="courier">Semua kurir</option><option value="food">PasarFood aktif</option><option value="goods">Barang aktif</option></select>
      <select id="fleetStatus" aria-label="Status"><option value="">Semua status</option><option value="working">Bertugas</option><option value="ready">Siap</option><option value="off">Offline</option><option value="locked">Dibatasi</option></select>
    </div><div class="fleetGeo">
      <div id="fleetMap"></div><aside><h3>Peta perjalanan</h3>
      <select id="focusDriver" aria-label="Pilih GPS driver"></select><div id="routeInfo"></div>
      <small>Ungu · TravelKita &nbsp; Merah · Kurir<br>Garis biru · Rute jalan perkiraan<br>Garis warna driver · Jejak GPS</small></aside>
    </div><div id="fleetList"></div></section>
    <p class="fleetNote">Status mengikuti tugas dan pilihan online driver. Waktu menunjukkan perubahan tahap terakhir dalam WIB.</p>
  </section>`;
}
function bindTeam(out,f,initial,tab){
  const root=out.querySelector('[data-pane="fleet"]');
  const names={ready:"Siap",working:"Bertugas",off:"Offline",locked:"Dibatasi"};
  const services={food:"PasarFood",travel:"TravelKita",goods:"Barang"};
  const time=at=>at?new Date(at).toLocaleString("id-ID",{timeZone:"Asia/Jakarta",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"—";
  let offset=0,seq=0,timer,debounce,stopped=false;
  const visible=()=>root.isConnected&&!root.hidden&&$("panel").open&&!document.hidden;
  async function request(op,extra){
    const r=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json","X-Pasar":"1"},
      body:JSON.stringify({action:"developer",op,secret:f.elements.secret.value,offset,
        query:$("fleetQuery").value,status:$("fleetStatus").value,service:$("fleetService").value,...extra}),
      signal:AbortSignal.timeout(22000)});
    const data=await r.json();
    if(!r.ok)throw Error(data.error||"Gagal memuat data");
    return data;
  }
  const monitor=fleetMonitor(root,request,refresh,services,time);
  function paint(d){
    offset=d.page;
    $("fleetTime").textContent="Diperbarui "+time(d.at)+" WIB · Otomatis tiap 5 detik";
    $("fleetStats").innerHTML=[["total","Total driver","users"],["working","Bertugas","navigation"],["ready","Siap","circle-check"],["off","Offline","moon"],["locked","Dibatasi","shield"],["waiting","Menunggu driver","clock"]].map(([key,label,icon])=>
      '<div>'+I(icon)+'<strong>'+d.stats[key]+'</strong><span>'+label+'</span></div>').join("");
    $("fleetList").innerHTML='<div class="fleetRow fleetLabels"><span>Driver</span><span>Status</span><span>Layanan & tugas</span><span>Progres</span><span>Terakhir</span></div>'+
      (d.drivers.map(x=>(x.jobs.length?x.jobs:[null]).map(j=>`<div class="fleetRow">
        <div class="fleetName">${I(x.travel?"car":"bike")}<div><b>${esc(x.name)}</b><small>#${x.id} · ${x.travel?"TravelKita":"Kurir"}</small></div></div>
        <div><span class="fleetTag ${x.status}">${names[x.status]}</span></div>
        <div>${j?services[j.service]+" #"+j.id:"Tanpa tugas"}</div><div>${j?j.stage:"—"}${j?.late?'<b class="lateRide">Lewat estimasi >10 menit</b>':""}${j?.gps?'<button class="seeGPS" data-gps="'+x.id+'-'+j.service+'-'+j.id+'">Lihat GPS</button>':j?'<small> · GPS tidak aktif</small>':""}</div><small>${time(j?.at)}</small></div>`).join("")).join("")||'<p class="fleetNote">Tidak ada driver yang sesuai.</p>')+
      '<div class="fleetPages">'+d.total+' driver'+(offset?'<button data-step="-1">Sebelumnya</button>':'')+((offset+1)*20<d.total?'<button data-step="1">Selanjutnya</button>':'')+'</div>';
    icons();monitor.paint(d);
  }
  async function refresh(){
    if(!visible()||stopped)return;
    clearTimeout(timer);
    const ticket=++seq;
    try{
      const r=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json","X-Pasar":"1"},
        body:JSON.stringify({action:"developer",op:"fleet",secret:f.elements.secret.value,offset,
          query:$("fleetQuery").value,status:$("fleetStatus").value,service:$("fleetService").value})});
      const d=await r.json();
      if(!root.isConnected||ticket!==seq||root.hidden)return;
      if(!r.ok){
        stopped=true;out.textContent="Sesi pemantauan berhenti. Silakan masuk kembali.";
        f.querySelector("details").open=true;$("error").textContent=d.error||"Periksa akses.";return;
      }
      paint(d);
    }catch{if(root.isConnected&&ticket===seq)$("fleetTime").textContent="Koneksi terganggu · Data terakhir ditampilkan"}
    finally{if(ticket===seq&&!stopped)schedule()}
  }
  function schedule(){
    clearTimeout(timer);
    if(root.isConnected&&!root.hidden&&!stopped)timer=setTimeout(()=>visible()?refresh():schedule(),5000);
  }
  function select(key){
    out.querySelectorAll("[data-pane]").forEach(el=>el.hidden=el.dataset.pane!==key);
    out.querySelectorAll("[data-tab]").forEach(el=>el.setAttribute("aria-pressed",el.dataset.tab===key));
    f.dataset.tab=key;if(key!=="fleet")monitor.clear();
    schedule();
  }
  $("reloadFleet").onclick=refresh;
  $("fleetList").onclick=e=>{if(e.target.dataset.gps)monitor.select(e.target.dataset.gps);if(e.target.dataset.step){offset+=Number(e.target.dataset.step);refresh()}};
  root.querySelector(".fleetTools").oninput=()=>{seq++;offset=0;clearTimeout(debounce);debounce=setTimeout(refresh,300)};
  out.querySelector(".teamNav").onclick=e=>{
    const key=e.target.closest("[data-tab]")?.dataset.tab;
    if(key){select(key);if(key==="fleet")refresh()}
  };
  select(tab);paint(initial);
}
