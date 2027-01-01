import {blocked} from "./review.mjs";
import {snapshot,gpsKey} from "./tracking.mjs";
const stages={assigned:"Menuju penjemputan",arrived:"Tiba di titik jemput",riding:"Mengantar penumpang"};
export function fleet(db,s,b={},at=Date.now(),cache){
  const drivers=new Map();
  const live=(id,travel,job,pickup,target)=>{
    const fix=snapshot(cache,gpsKey(travel,job),id,at);
    return fix&&target&&drivers.get(id)?.status!=="locked"?{...fix,pickup,target}:null;
  };
  s.users.forEach((u,id)=>{
    const travel=u.category==="travelDriver";
    if(!travel&&u.category!=="courier")return;
    const locked=blocked(u)||(travel&&(!u.phone||!u.plate||!u.vehicle||u.review!=="approved"));
    drivers.set(id,{id,name:u.name,travel,jobs:[],status:locked?"locked":u.online?"ready":"off"});
  });
  let waiting=0;
  for(const o of s.orders){
    const n=o.times.length;
    if(o.cancel||n<3||n>=6)continue;
    if(o.courier==null){if(n<=4)waiting++;continue}
    const stage=o.handoff?"Menunggu konfirmasi pembeli":n===5?(o.atDoor?"Tiba di tujuan":"Sedang mengantar"):
      n===4?"Sudah diambil":o.atShop?"Tiba di toko":"Menuju toko";
    drivers.get(o.courier)?.jobs.push({id:o.id,service:o.food?"food":"goods",stage,
      gps:o.handoff?null:live(o.courier,false,o.id,n===3,n===3?o.pickup:o.destination),
      at:Math.max(o.times.at(-1),o.claimedAt||0,o.atShop||0,o.atDoor||0,o.handoff?.time||0)});
  }
  for(const t of db.prepare("SELECT t.id,t.driver,t.state,t.start,t.finish,t.seconds,p.at FROM trips t LEFT JOIN trip_progress p ON p.trip=t.id AND p.state=t.state WHERE t.state IN ('assigned','arrived','riding') OR (t.state='open' AND t.created>?)").all(at-900000)){
    if(t.state==="open"){waiting++;continue}
    drivers.get(t.driver)?.jobs.push({id:t.id,service:"travel",stage:stages[t.state],at:t.at,
      gps:live(t.driver,true,t.id,t.state!=="riding",t.state==="riding"?t.finish:t.start),
      late:!!(t.state==="riding"&&t.at&&t.seconds&&at>t.at+t.seconds*1000+600000)});
  }
  const stats={total:drivers.size,working:0,ready:0,off:0,locked:0,waiting};
  const rows=[],q=String(b.query||"").slice(0,80).toLowerCase().trim();
  for(const d of drivers.values()){
    if(d.jobs.length&&d.status!=="locked")d.status="working";
    stats[d.status]++;
    if(q&&!(d.name+" #"+d.id).toLowerCase().includes(q))continue;
    if(b.status&&d.status!==b.status)continue;
    if(b.service==="travel"&&!d.travel||b.service==="courier"&&d.travel)continue;
    if(["goods","food"].includes(b.service)&&!d.jobs.some(j=>j.service===b.service))continue;
    rows.push(d);
  }
  rows.sort((a,b)=>Number(!!b.jobs.length)-Number(!!a.jobs.length)||a.id-b.id);
  const page=Math.min(Math.max(0,Math.ceil(rows.length/20)-1),Number.isSafeInteger(b.offset)?Math.max(0,b.offset):0);
  return {stats,at,page,total:rows.length,drivers:rows.slice(page*20,page*20+20)};
}
