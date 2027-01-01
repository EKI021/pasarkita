import {point,fare} from "./delivery.mjs";

async function get(url){
  try{
    const r=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(8500)});
    if(r.ok)return await r.json();
  }catch{}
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
export function travelPrice(meters,env){
  const perKm=Number(env.TRAVEL_PER_KM||4000),minimum=Number(env.TRAVEL_MINIMUM||10000);
  if(![perKm,minimum].every(n=>Number.isSafeInteger(n)&&n>0&&n<=1000000))throw Error("Invalid rate");
  return {price:Math.max(minimum,Math.ceil(meters*perKm/1000)),minimum,perKm};
}
export async function roadQuote(b,env,check,str){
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
    const data=await get("https://router.project-osrm.org/route/v1/driving/"+coords+"?overview=simplified&geometries=geojson&steps=false");
    const route=data?.routes?.[0];
    check(data?.code==="Ok"&&route?.geometry?.coordinates?.length,"Rute mobil belum ditemukan. Geser pin ke jalan atau coba lagi.");
    path=route.geometry.coordinates.map(([x,y])=>[y,x]);
    meters=Math.ceil(route.distance);seconds=Math.ceil(route.duration);
  }
  check(path.length>=2&&[meters,seconds].every(x=>Number.isSafeInteger(x)&&x>0),"Data rute tidak lengkap. Pilih titik lain.");
  check(fare(start,coordinate(path[0])).meters<=250&&fare(finish,coordinate(path.at(-1))).meters<=250,"Pin terlalu jauh dari jalan mobil. Geser ke jalan terdekat.");
  return {start,finish,origin,destination,path,meters,seconds,traffic,delay,...travelPrice(meters,env)};
}
export function saveQuote(db,id,route){
  const {path,...data}=route;
  const quoteId=crypto.randomUUID(),expires=Date.now()+180000;
  db.prepare("DELETE FROM travel_quotes WHERE expires<=?").run(Date.now());
  db.prepare("INSERT INTO travel_quotes VALUES(?,?,?,?)").run(quoteId,id,expires,JSON.stringify(data));
  return {...route,quoteId,expires};
}
