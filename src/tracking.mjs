import {point,fare} from "./delivery.mjs";
import {restricted} from "./ops.mjs";
import crypto from "node:crypto";

// Only the latest fix exists in this Durable Object's memory.
export function track(cache,s,id,b,check,now){
  for(const [k,v] of cache)if(now-v.at>=45000)cache.delete(k);
  const o=s.orders.find(x=>x.id===b.id);
  check(o&&Number.isInteger(o.courier)&&[o.buyer,o.owner,o.courier].includes(id)&&!restricted(s.users[id]),"Lokasi tidak tersedia.");
  const driver=id===o.courier;
  const current=cache.get(o.id);
  if(b.op==="stop"){
    check(driver);
    if(current?.token===b.token)cache.delete(o.id);
    return {};
  }
  if(o.cancel||o.handoff||![3,4,5].includes(o.times.length)||restricted(s.users[o.courier])){
    cache.delete(o.id);
    return {ended:true};
  }
  if(b.op==="start"){
    check(driver);
    const token=crypto.randomUUID();
    cache.set(o.id,{token,at:now});
    return {token};
  }
  if(b.op==="update"){
    check(driver&&current&&current.token===b.token,"Berbagi lokasi berakhir. Aktifkan kembali.");
    check(Number.isFinite(b.accuracy)&&b.accuracy>0&&b.accuracy<=200,"Akurasi GPS terlalu rendah.");
    const pin=point(b.pin,check);
    Object.assign(current,{pin,accuracy:Math.ceil(b.accuracy),at:now});
  }else check(b.op==="read");
  if(!current?.pin)return {active:false};
  const pickup=o.times.length===3;
  const target=pickup?o.pickup:o.destination;
  const meters=fare(current.pin,target).meters;
  const arrived=pickup?o.atShop:o.atDoor;
  return {active:true,pin:current.pin,accuracy:current.accuracy,age:now-current.at,
    target,pickup,meters,arrived:!!arrived,minutes:Math.max(1,Math.ceil(meters*60/20000))};
}
