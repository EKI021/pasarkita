function fleetMonitor(root,request,refresh,services,time){
  const box=root.querySelector("#fleetMap"),picker=root.querySelector("#focusDriver"),
    info=root.querySelector("#routeInfo"),alerts=root.querySelector("#fleetSOS");
  const ll=pin=>pin.split(",").map(Number);
  const key=(d,j)=>d.id+"-"+j.service+"-"+j.id;
  let map,layer,entries=[],focus="",generation=0,route,lastTry=0,expiry,previous="",note="";
  function reset(){
    generation++;route=null;lastTry=0;note="";previous="";
  }
  function clear(){
    clearTimeout(expiry);entries=[];reset();layer?.clearLayers();info.textContent="";
    picker.innerHTML='<option value="">Semua GPS di halaman ini</option>';
    if(map){map.remove();map=null;layer=null}
  }
  async function plan(entry){
    const {d,j}=entry,ticket=++generation;
    lastTry=Date.now();note="Menghitung rute jalan…";route=null;
    try{
      const r=await request("driverRoute",{driver:d.id,job:j.id,serviceId:j.service});
      if(ticket!==generation||!root.isConnected)return;
      route=r;note="";
    }catch(e){
      if(ticket!==generation)return;
      note="Rute jalan belum tersedia. GPS dan jejak tetap ditampilkan.";
    }
    if(root.isConnected)draw();
  }
  function select(value){
    focus=value;picker.value=value;reset();draw();
  }
  function draw(){
    if(!root.isConnected||root.hidden||document.hidden||!window.L)return;
    clearTimeout(expiry);
    const now=Date.now();
    entries=entries.filter(x=>x.until>now);
    if(!entries.some(x=>x.key===focus)&&focus){focus="";reset()}
    if(!map){
      map=L.map(box,{scrollWheelZoom:false,preferCanvas:true,zoomControl:false}).setView([-2,118],4);
      L.control.zoom({position:"bottomleft"}).addTo(map);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
      layer=L.layerGroup().addTo(map);
    }
    layer.clearLayers();
    const rows=entries.filter(x=>!focus||x.key===focus),points=[];
    picker.innerHTML='<option value="">Semua GPS di halaman ini ('+entries.length+')</option>'+entries.map(x=>'<option value="'+x.key+'">'+esc(x.d.name)+' · '+services[x.j.service]+' #'+x.j.id+'</option>').join("");
    picker.value=focus;
    info.textContent=entries.length?"Pilih driver untuk melihat tujuan dan estimasi rute.":"Belum ada GPS aktif di halaman ini.";
    if(entries.length)expiry=setTimeout(draw,Math.min(...entries.map(x=>x.until-now>25000?x.until-now-25000:x.until-now))+1);
    for(const row of rows){
      const {d,j}=row,g=j.gps,age=45000-(row.until-now),stale=age>=20000;
      const pos=ll(g.pin),target=ll(g.target);
      const color=stale?"#756a68":d.travel?"#783aa5":"#bd2153";
      const direction=stale?"Posisi terakhir":g.heading==null?"Arah belum terukur":["Utara","Timur laut","Timur","Tenggara","Selatan","Barat daya","Barat","Barat laut"][Math.round(g.heading/45)%8];
      points.push(pos);
      if(g.trail.length>1)L.polyline(g.trail.map(ll),{color,weight:5}).addTo(layer);
      const marker=L.marker(pos,{icon:L.divIcon({className:"fleetPin",iconSize:[32,32],
        html:'<span style="background:'+color+';transform:rotate('+(stale||g.heading==null?0:g.heading-90)+'deg)">'+(stale||g.heading==null?"●":"➤")+'</span>'})}).addTo(layer);
      marker.bindTooltip(esc(d.name)+" · "+services[j.service]+(stale?" · GPS lama":""),{permanent:!!focus||rows.length<5,direction:"top",offset:[0,-14]});
      marker.on("click",()=>select(row.key));
      if(!focus)continue;
      points.push(target);
      const label=g.pickup?(d.travel?"Titik jemput":"Toko"):(d.travel?"Tujuan penumpang":"Tujuan pembeli");
      L.circleMarker(target,{weight:3,radius:9,color:"white",fillColor:"#573629",fillOpacity:1}).bindTooltip(label,{permanent:true,direction:"top"}).addTo(layer);
      if(stale){if(route||lastTry)reset();note="GPS lama · menunggu sinyal baru"}
      else if(now-lastTry>=60000)plan(row);
      if(route){
        L.polyline(route.path,{color:"#365cab",weight:4,opacity:.88}).addTo(layer).bringToBack();
        points.push(...route.path);
      }
      const eta=route?(route.meters/1000).toLocaleString("id-ID",{maximumFractionDigits:2})+" km · ±"+Math.ceil(route.seconds/60)+" menit · "+(route.traffic?"dengan lalu lintas":"tanpa lalu lintas langsung"):"";
      info.innerHTML='<b>'+esc(d.name)+' · '+esc(j.stage)+'</b><span>'+direction+' · GPS ±'+g.accuracy+' m · '+Math.floor(age/1000)+' detik lalu</span><span>'+esc(note||eta)+'</span><a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&origin='+encodeURIComponent(g.pin)+'&destination='+encodeURIComponent(g.target)+'">'+label+' ↗</a>';
    }
    const state=rows.map(x=>x.key).join()+":"+focus+":"+!!route;
    if(!points.length&&previous)map.setView([-2,118],4,{animate:false});
    if(points.length&&(state!==previous||!map.getBounds().contains(points[0])))map.fitBounds(points,{padding:[55,55],maxZoom:16,animate:false});
    previous=state;
  }
  picker.onchange=()=>select(picker.value);
  alerts.onclick=async e=>{
    const alertId=Number(e.target.dataset.ack);
    if(!alertId||!confirm("Tandai SOS sudah ditindaklanjuti oleh Team IT?"))return;
    try{await request("ackSOS",{alert:alertId});refresh()}catch(e){alert(e.message)}
  };
  function paint(data){
    alerts.innerHTML=(data.sos||[]).map(a=>'<div role="alert">SOS · Driver #'+a.driver+' · '+a.kind+' #'+a.job+' · '+time(a.at)+' <button data-ack="'+a.id+'">Sudah ditindaklanjuti</button></div>').join("");
    if(root.hidden||document.hidden)return;
    const before=entries.find(x=>x.key===focus);
    entries=data.drivers.flatMap(d=>d.jobs.filter(j=>j.gps).map(j=>({d,j,key:key(d,j),until:Date.now()+45000-j.gps.age})));
    if(before&&before.j.gps.target!==entries.find(x=>x.key===focus)?.j.gps.target)reset();
    draw();
  }
  const observer=new MutationObserver(()=>{if(!root.isConnected){clear();observer.disconnect();document.removeEventListener("visibilitychange",visibility)}});
  observer.observe($("panel"),{childList:true,subtree:true});
  function visibility(){if(document.hidden)clear();else if(!root.hidden)refresh()}
  document.addEventListener("visibilitychange",visibility);
  return {paint,clear,select(value){select(value);picker.scrollIntoView({block:"center"})}};
}
