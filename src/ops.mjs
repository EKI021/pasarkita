import {summary} from "./finance.mjs";
import {TOTP} from "otpauth";
import crypto from "node:crypto";

export function initOps(db){
  db.exec("CREATE TABLE IF NOT EXISTS factor(actor INTEGER PRIMARY KEY, session TEXT, until INTEGER, counter INTEGER)");
  db.exec("CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, reporter INTEGER, kind TEXT, target INTEGER, reason TEXT, at INTEGER, resolution TEXT, UNIQUE(reporter,kind,target))");
}
export function factor(db,env,id,session,code,check,now=Date.now()){
  const secret=env.DEVELOPER_TOTP;
  check(typeof secret==="string"&&/^[A-Z2-7]{32}$/.test(secret),"Pengelola perlu memasang DEVELOPER_TOTP.");
  const key=crypto.createHash("sha256").update(session+secret).digest("hex");
  const last=db.prepare("SELECT * FROM factor WHERE actor=?").get(id);
  if(last?.session===key&&last.until>now)return;
  const otp=new TOTP({secret});
  const delta=typeof code==="string"&&/^\d{6}$/.test(code)?otp.validate({token:code,timestamp:now,window:1}):null;
  const counter=Math.floor(now/30000)+delta;
  check(delta!==null&&counter>(last?.counter??-1),"Masukkan kode Authenticator baru.");
  db.prepare("INSERT OR REPLACE INTO factor VALUES(?,?,?,?)").run(id,key,now+300000,counter);
}
export function metrics(s){
  const done=s.orders.filter(o=>!o.cancel&&o.times.length===6);
  const sum=key=>done.reduce((n,o)=>n+(o[key]||0),0);
  const day=t=>new Date(t+7*3600000).toISOString().slice(0,10);
  const growth=Array.from({length:14},(_,i)=>({day:day(Date.now()-(13-i)*86400000),n:0}));
  for(const u of s.users)if(Number.isFinite(u.verifiedAt)){
    const bar=growth.find(g=>g.day===day(u.verifiedAt));if(bar)bar.n++;
  }
  return {growth,completed:done.length,sales:sum("total")-sum("fee"),fees:sum("fee")};
}
export const restricted=u=>!!u&&(u.banned||u.until>Date.now());
export function report(db,s,id,b,check,str){
  const x=(b.kind==="post"?s.social?.posts:b.kind==="product"?s.products:[] )?.[b.target];
  check(Number.isSafeInteger(b.target)&&x&&!x.deleted&&!x.hidden);
  db.prepare("INSERT OR IGNORE INTO reports(reporter,kind,target,reason,at) VALUES(?,?,?,?,?)").run(id,b.kind,b.target,str(b.reason,300),Date.now());
}
export function overview(db,s,b){
  const items=[];
  for(const [kind,rows] of [["product",s.products],["post",s.social?.posts||[]]]){
    rows.forEach((x,target)=>{if(!x.deleted)items.push({kind,target,src:x.hidden?"":kind==="product"?"/photos/"+target:"/moments/"+x.key,video:!!x.video,label:x.name||x.caption,owner:x.owner??x.author,hidden:!!x.hidden})});
  }
  const page=Number.isSafeInteger(b.contentPage)&&b.contentPage>=0?b.contentPage:0;
  return {...metrics(s),finance:summary(s),refunds:s.orders.filter(o=>o.payment==="refundPending").map(o=>({id:o.id,amount:o.total,invoice:o.invoice.id})),issues:s.orders.filter(o=>o.invoice?.issue).map(o=>o.invoice.ref),items:items.reverse().slice(page*15,page*15+15),itemCount:items.length,
    reports:db.prepare("SELECT * FROM reports WHERE resolution IS NULL ORDER BY id LIMIT 30").all(),
    transactions:s.orders.slice(0,30).map(o=>({id:o.id,total:o.total,method:o.method,status:o.cancel?"Batal":o.times.length===6?"Selesai":"Berjalan",payment:o.payment})),
    funds:s.orders.filter(fundable).slice(0,40).map(o=>({id:o.id,fee:o.fee,courier:o.courier})),
    transfers:(s.payouts||[]).slice(0,40).map(({ref,uid,amount,status,provider})=>({ref,uid,amount,status,provider}))};
}
export function fundable(o){
  return !o.cancel&&o.times.length===6&&o.payment==="paid"&&["QRIS","Transfer"].includes(o.method)&&Number.isInteger(o.courier)&&Number.isSafeInteger(o.fee)&&o.fee>0&&!o.settledAt&&!o.funded;
}
export function operate(db,s,b,check,log,policy){
  const {target,op}=b;
  check(Number.isSafeInteger(target)&&target>=0);
  if(["suspend","ban","restore"].includes(op)){
    const x=s.users[target];
    check(x&&!policy.admin(x,target),"Akun pengelola dilindungi.");
    check(op==="restore"||!s.orders.some(o=>!o.cancel&&o.times.length<6&&[o.owner,o.buyer,o.courier].includes(target)),"Selesaikan pesanan aktif sebelum membatasi akun.");
    x.banned=op==="ban";x.until=op==="suspend"?Date.now()+86400000:0;
    if(op!=="restore")db.prepare("DELETE FROM sessions WHERE id=?").run(target);
  }else if(op==="fund"){
    const o=s.orders.find(x=>x.id===target);
    check(o&&fundable(o)&&o.fee===b.fee,"Periksa ulang dana dan pesanan.");
    o.funded=Date.now();
  }else if(op==="resolve"){
    check(db.prepare("SELECT id FROM reports WHERE id=? AND resolution IS NULL").get(target));
    db.prepare("UPDATE reports SET resolution=? WHERE id=?").run("Ditinjau",target);
  }else{
    check(["hide","release"].includes(op)&&["post","product"].includes(b.kind));
    const x=(b.kind==="post"?s.social?.posts:s.products)?.[target];
    check(x&&!x.deleted);x.hidden=op==="hide";
    if(x.hidden&&b.kind==="product")for(const u of s.users){delete u.cart?.[target];delete u.foodCart?.[target]}
  }
  log(target,["hide","release"].includes(op)?op+" "+b.kind:op);
  return {saved:true};
}
