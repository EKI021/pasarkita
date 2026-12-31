import {buildPushPayload} from "@block65/webcrypto-web-push";
import {restricted} from "./ops.mjs";

export function initPush(db){
  db.exec("CREATE TABLE IF NOT EXISTS devices(endpoint TEXT PRIMARY KEY,session TEXT,sub TEXT)");
  db.exec("CREATE INDEX IF NOT EXISTS push_session ON devices(session)");
  db.exec("CREATE TABLE IF NOT EXISTS push_identity(id INTEGER PRIMARY KEY,publicKey TEXT,privateKey TEXT)");
}
const identity=db=>db.prepare("SELECT publicKey,privateKey FROM push_identity WHERE id=1").get();
async function publicKey(db){
  const old=identity(db);
  if(old)return old.publicKey;
  const pair=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
  const raw=await crypto.subtle.exportKey("raw",pair.publicKey);
  const {d}=await crypto.subtle.exportKey("jwk",pair.privateKey);
  db.prepare("INSERT OR IGNORE INTO push_identity VALUES(1,?,?)").run(Buffer.from(raw).toString("base64url"),d);
  return identity(db).publicKey;
}
const endpoints=/^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com)\/[a-zA-Z0-9_:.\/-]+$/;
export async function pushAction(db,session,b,check,origin){
  if(b.op==="key")return {key:await publicKey(db)};
  if(b.op==="off"){
    db.prepare("DELETE FROM devices WHERE session=?").run(session);
    return {};
  }
  if(b.op==="test"){
    const row=db.prepare("SELECT * FROM devices WHERE session=?").get(session);
    check(row,"Aktifkan notifikasi di perangkat ini dahulu.");
    check(await deliver(db,row,"Uji notifikasi berhasil. Ponsel Anda siap menerima kabar PasarKita.",origin),"Layanan push belum menerima notifikasi. Coba aktifkan ulang.");
    return {};
  }
  const sub=b.sub;
  check(b.op==="on"&&identity(db)&&typeof sub?.endpoint==="string"&&sub.endpoint.length<2048&&
    endpoints.test(sub.endpoint)&&!sub.endpoint.includes("..")&&
    typeof sub.keys?.auth==="string"&&/^[\w-]{22}$/.test(sub.keys.auth)&&
    typeof sub.keys.p256dh==="string"&&/^B[\w-]{86}$/.test(sub.keys.p256dh),"Langganan perangkat tidak valid.");
  const clean={endpoint:sub.endpoint,keys:{auth:sub.keys.auth,p256dh:sub.keys.p256dh}};
  db.prepare("DELETE FROM devices WHERE session=? OR session NOT IN (SELECT token FROM sessions)").run(session);
  db.prepare("INSERT OR REPLACE INTO devices VALUES(?,?,?)").run(clean.endpoint,session,JSON.stringify(clean));
  return {};
}
async function deliver(db,row,text,origin){
  try{
    const sub=JSON.parse(row.sub);
    if(sub.endpoint!==row.endpoint||!endpoints.test(row.endpoint))return false;
    const payload=await buildPushPayload({data:text,options:{ttl:300,urgency:"high"}},sub,{...identity(db),subject:origin});
    const result=await fetch(row.endpoint,{...payload,redirect:"error",signal:AbortSignal.timeout(8000)});
    if([404,410].includes(result.status))db.prepare("DELETE FROM devices WHERE endpoint=? AND session=?").run(row.endpoint,row.session);
    return result.ok;
  }catch{return false}
}
export const noticeKind=view=>["dm","support","orderChat"].includes(view)?"chat":
  view==="detail"?"promo":view==="orders"?"driver":"orders";
const messages={
  dm:"Ada pesan pribadi baru.",support:"Ada pesan baru dari layanan bantuan.",
  orderChat:"Ada pesan baru di chat pesanan.",orders:"Ada pesanan yang siap dijemput.",
  detail:"Ada diskon baru. Lihat produk yang sedang promo."
};
export function deviceNotice(event){
  const title=({dm:"Chat",support:"Bantuan",orderChat:"Chat pesanan",orders:"Tugas kurir",detail:"Promo",account:"Verifikasi",track:"Pesanan"})[event.view]||"Notifikasi";
  const body=messages[event.view]||event.label.split(" · ")[0].split(" #PK")[0];
  return {seq:event.seq,title,body};
}
export async function sendPush(db,users,events,origin){
  const query="SELECT d.*,s.id FROM devices d JOIN sessions s ON s.token=d.session WHERE s.expires>?";
  const now=Date.now();
  const broadcast=events.has("buyer")||events.has("courier");
  const rows=broadcast?db.prepare(query).all(now):
    [...events.keys()].flatMap(target=>db.prepare(query+" AND s.id=?").all(now,Number(target.slice(1))));
  const jobs=[];
  for(const row of rows){
    const user=users[row.id];
    if(!user||restricted(user))continue;
    const pending=[].concat(events.get("u"+row.id)||[],events.get(user.category||"buyer")||[]);
    for(const event of pending){
      if(!user.muted?.includes(noticeKind(event.view)))jobs.push(()=>deliver(db,row,deviceNotice(event),origin));
    }
  }
  for(let i=0;i<jobs.length;i+=5){
    const results=await Promise.all(jobs.slice(i,i+5).map(send=>send()));
    if(results.includes(false))console.warn("Sebagian notifikasi tidak terkirim.");
  }
}
