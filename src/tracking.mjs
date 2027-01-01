import {point,fare} from "./delivery.mjs";
import {blocked} from "./review.mjs";
import crypto from "node:crypto";

const lifetime=45000;
export const gpsKey=(travel,id)=>travel?"travel:"+id:id;
function assignment(db,s,b){
  if(!Number.isSafeInteger(b.id))return;
  if(b.travel===true){
    const t=db.prepare("SELECT rider,driver,start,finish,state FROM trips WHERE id=?").get(b.id);
    if(!t||!Number.isInteger(t.driver))return;
    const pickup=t.state!=="riding";
    return {driver:t.driver,participants:[t.driver,t.rider],pickup,target:pickup?t.start:t.finish,
      arrived:t.state==="arrived",ended:!["assigned","arrived","riding"].includes(t.state)};
  }
  const o=s.orders.find(x=>x.id===b.id);
  if(!Number.isInteger(o?.courier))return;
  const pickup=o.times.length===3;
  return {driver:o.courier,participants:[o.buyer,o.owner,o.courier],pickup,target:pickup?o.pickup:o.destination,
    arrived:!!(pickup?o.atShop:o.atDoor),ended:!!(o.cancel||o.handoff||![3,4,5].includes(o.times.length))};
}
function bearing(a,b){
  const rad=Math.PI/180,[lat,lon]=a.split(",").map(n=>n*rad),[y,x]=b.split(",").map(n=>n*rad);
  return (Math.atan2(Math.sin(x-lon)*Math.cos(y),Math.cos(lat)*Math.sin(y)-Math.sin(lat)*Math.cos(y)*Math.cos(x-lon))/rad+360)%360;
}
export function snapshot(cache,key,driver,now){
  const v=cache?.get(key);
  if(!v?.pin||v.driver!==driver||now-v.at>=lifetime)return null;
  return {pin:v.pin,accuracy:v.accuracy,age:now-v.at,heading:v.heading,
    trail:v.trail.filter(x=>now-x.at<lifetime).map(x=>x.pin)};
}
export function track(cache,s,id,b,check,now,db){
  for(const [k,v] of cache)if(now-v.at>=lifetime)cache.delete(k);
  const job=assignment(db,s,b);
  check(job&&job.participants.includes(id)&&!blocked(s.users[id]),"Lokasi tidak tersedia.");
  const driver=id===job.driver,key=gpsKey(b.travel===true,b.id),current=cache.get(key);
  if(b.op==="stop"){
    check(driver);
    if(current?.token===b.token)cache.delete(key);
    return {};
  }
  if(job.ended||blocked(s.users[job.driver])||!job.target){
    cache.delete(key);return {ended:true};
  }
  if(b.op==="start"){
    check(driver);
    const token=crypto.randomUUID();
    cache.set(key,{token,at:now,driver:id,trail:[]});
    return {token};
  }
  if(b.op==="update"){
    check(driver&&current&&current.driver===id&&current.token===b.token,"Berbagi lokasi berakhir. Aktifkan kembali.");
    check(Number.isFinite(b.accuracy)&&b.accuracy>0&&b.accuracy<=200,"Akurasi GPS terlalu rendah.");
    const pin=point(b.pin,check);
    const moved=current.pin&&fare(current.pin,pin).meters>Math.max(5,current.accuracy,b.accuracy);
    const heading=Number.isFinite(b.heading)&&b.heading>=0&&b.heading<360?b.heading:moved?bearing(current.pin,pin):null;
    current.trail=current.trail.filter(x=>now-x.at<lifetime).slice(-9);
    current.trail.push({pin,at:now});
    Object.assign(current,{pin,accuracy:Math.ceil(b.accuracy),heading,at:now});
  }else check(b.op==="read");
  const fix=snapshot(cache,key,job.driver,now);
  if(!fix)return {active:false};
  const {target,pickup,arrived}=job,meters=fare(fix.pin,target).meters;
  return {...fix,active:true,target,pickup,meters,arrived,minutes:Math.max(1,Math.ceil(meters*60/20000))};
}
export function sendSOS(db,s,id,b,policy,check,at){
  const task=assignment(db,s,b);
  check(task&&!task.ended&&task.driver===id&&!blocked(s.users[id]),"Tugas tidak aktif.");
  const admin=s.users.findIndex((u,i)=>policy.admin(u,i));
  check(admin>=0,"Team IT belum tersedia. Hubungi layanan darurat setempat.");
  const kind=b.travel===true?"TravelKita":"Pengiriman";
  check(!db.prepare("SELECT id FROM fleet_sos WHERE driver=? AND kind=? AND job=? AND closed IS NULL").get(id,kind,b.id),"SOS sudah tercatat. Hubungi layanan darurat jika diperlukan.");
  db.prepare("INSERT INTO fleet_sos(driver,kind,job,at) VALUES(?,?,?,?)").run(id,kind,b.id,at);
  db.prepare("INSERT INTO notices(audience,label,view,ref,time) VALUES(?,?,?,?,?)").run("u"+admin,"SOS driver · "+kind+" #"+b.id,"developer",0,at);
}
