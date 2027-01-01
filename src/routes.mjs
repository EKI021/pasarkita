import {point,fare} from "./delivery.mjs";

async function get(url,provider){
  try{
    const r=await fetch(url,{redirect:"manual",signal:AbortSignal.timeout(provider?6500:8500),
      headers:{"User-Agent":"PasarKita-TravelKita/4 (+https://pasarkita.myskill.workers.dev)","Accept":"application/json"}});
    if(provider&&!r.ok)console.warn("TravelKita",provider,r.status);
    if(provider&&r.status===400)return await r.json();
    if(r.ok)return await r.json();
  }catch(e){if(provider)console.warn("TravelKita",provider,e.name)}
}
const coordinate=pair=>pair.map(x=>Number(x).toFixed(6)).join(",");
export async function travelSearch(b,check,str){
  const q=str(b.input,140);
  check(q.length>=3,"Ketik minimal tiga karakter.");
  const data=await get("https://photon.komoot.io/api/?q="+encodeURIComponent(q)+"&limit=6&countrycode=id");
  check(Array.isArray(data?.features),"Pencarian alamat sedang tidak tersedia. Gunakan GPS atau pilih titik pada peta.");
  const items=[];
  for(const {properties:p,geometry:g} of data.features){
    if(p?.countrycode?.toUpperCase()!=="ID"||g?.type!=="Point")continue;
    const label=[...new Set([p.name,p.street,p.housenumber,p.district,p.city,p.county,p.state].filter(Boolean))].join(", ").slice(0,160);
    if(label)items.push({label,pin:coordinate([g.coordinates[1],g.coordinates[0]])});
  }
  return {items};
}
export function travelRates(settings={},now=Date.now()){
  const today=new Date(now+7*3600000).toISOString().slice(0,10);
  const {base=5000,special=null,from="",to="",version=0}=settings;
  const holiday=!!special&&from<=today&&today<=to;
  return {base,special,from,to,version,holiday,rate:holiday?special:base};
}
export function setTravelRates(db,s,id,b,check){
  const {base,special,from,to,version}=b.rates||{};
  const current=travelRates(s.travelRates);
  check(current.version===version,"Tarif telah diubah. Perbarui dashboard dahulu.");
  const valid=x=>Number.isSafeInteger(x)&&x>=1&&x<=1000000;
  const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
  check(valid(base),"Tarif normal harus Rp1 sampai Rp1.000.000 per 2 km.");
  check(special===null?from===""&&to==="":valid(special)&&date(from)&&date(to)&&from<=to,"Lengkapi tarif khusus dan rentang tanggal yang benar.");
  s.travelRates={base,special,from,to,version:version+1};
  db.prepare("INSERT INTO review_log(actor,subject,event,at) VALUES(?,?,?,?)").run(id,id,
    "Tarif TravelKita per 2 km · Rp"+base+(special?" · Rp"+special+" ("+from+" – "+to+" WIB)":" · tanpa tarif khusus"),Date.now());
}
export function travelPrice(meters,settings,now){
  const {rate,holiday}=travelRates(settings,now);
  const units=Math.max(1,Math.ceil(meters/2000));
  return {price:units*rate,rate,units,holiday};
}
export async function roadQuote(b,env,check,str,allowBackup=()=>true){
  const start=point(b.start,check),finish=point(b.finish,check);
  const origin=str(b.origin,160),destination=str(b.destination,160);
  check(start!==finish,"Pilih dua titik yang berbeda.");
  const key=env.TOMTOM_API_KEY;
  let path,meters,seconds,traffic=false,delay=0;
  if(key){
    const data=await get("https://api.tomtom.com/routing/1/calculateRoute/"+start+":"+finish+"/json?travelMode=car&routeType=fastest&traffic=true&departAt=now&routeRepresentation=polyline&key="+encodeURIComponent(key));
    const route=data?.routes?.[0],s=route?.summary;
    if(s&&route.legs?.[0]?.points?.length){
      path=route.legs[0].points.map(p=>[p.latitude,p.longitude]);
      meters=s.lengthInMeters;seconds=s.travelTimeInSeconds;delay=s.trafficDelayInSeconds||0;
      traffic=true;
    }
  }
  if(!path){
    const coords=[start,finish].map(p=>p.split(",").reverse().join(",")).join(";");
    const query="/route/v1/driving/"+coords+"?overview=simplified&geometries=geojson&steps=false";
    const valid=d=>{
      const r=d?.routes?.[0],points=r?.geometry?.coordinates;
      return d?.code==="Ok"&&Array.isArray(points)&&points.length>=2&&
        points.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]))&&
        Number.isFinite(r.distance)&&Number.isFinite(r.duration);
    };
    const noRoad=d=>["NoRoute","NoSegment"].includes(d?.code);
    let data=await get("https://router.project-osrm.org"+query,"OSRM");
    if(!valid(data)&&!noRoad(data)&&allowBackup()){
      data=await get("https://routing.openstreetmap.de/routed-car"+query,"OSRM-DE");
    }
    check(!noRoad(data),"Rute mobil tidak ditemukan antara kedua pin. Periksa akses jalan di titik jemput dan tujuan.");
    check(valid(data),"Rute mobil sementara tidak tersedia. Kedua pin tetap tersimpan di peta. Coba hitung ulang sebentar lagi.");
    const route=data.routes[0];
    path=route.geometry.coordinates.map(([x,y])=>[y,x]);
    meters=Math.ceil(route.distance);seconds=Math.ceil(route.duration);
  }
  check(path.length>=2&&[meters,seconds].every(x=>Number.isSafeInteger(x)&&x>0),"Data rute tidak lengkap. Pilih titik lain.");
  check(fare(start,coordinate(path[0])).meters<=250&&fare(finish,coordinate(path.at(-1))).meters<=250,"Pin terlalu jauh dari jalan mobil. Geser ke jalan terdekat.");
  return {start,finish,origin,destination,path,meters,seconds,traffic,delay,...travelPrice(meters)};
}
export function saveQuote(db,id,route){
  const {path,...data}=route;
  const quoteId=crypto.randomUUID(),expires=Date.now()+180000;
  db.prepare("DELETE FROM travel_quotes WHERE expires<=?").run(Date.now());
  db.prepare("INSERT INTO travel_quotes VALUES(?,?,?,?)").run(quoteId,id,expires,JSON.stringify(data));
  return {...route,quoteId,expires};
}
