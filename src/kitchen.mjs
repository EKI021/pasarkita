export const merchant=u=>["seller","food"].includes(u?.category);
export const requiresBank=u=>u?.category==="food"||u?.category==="seller"&&u.goodsOnly;
export function schedule(b,check){
  if(b.manual===true)return null;
  const valid=v=>typeof v==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  check(valid(b.start)&&valid(b.end)&&b.start!==b.end&&[7,8,9].includes(b.zone),"Periksa jam buka, jam tutup, dan zona waktu.");
  return {start:b.start,end:b.end,zone:b.zone};
}
export function accepting(u,time){
  if(!u.foodOpen)return false;
  if(!u.hours)return true;
  const {start,end,zone}=u.hours;
  const local=new Date(time+zone*3600000).toISOString().slice(11,16);
  return start<end?local>=start&&local<end:local>=start||local<end;
}
