import {encryptNotification,vapidHeaders} from "@block65/webcrypto-web-push";
import {restricted} from "./ops.mjs";

export function initPush(db){
  db.exec("CREATE TABLE IF NOT EXISTS devices(endpoint TEXT PRIMARY KEY,session TEXT,sub TEXT)");
  db.exec("CREATE INDEX IF NOT EXISTS push_session ON devices(session)");
  db.exec("CREATE TABLE IF NOT EXISTS push_jobs(k TEXT PRIMARY KEY,session TEXT,due INTEGER,tries INTEGER,kind TEXT,body TEXT)");
  db.exec("CREATE INDEX IF NOT EXISTS push_due ON push_jobs(due)");
  db.exec("CREATE TABLE IF NOT EXISTS push_status(session TEXT PRIMARY KEY,k TEXT,status TEXT,at INTEGER)");
  db.exec("CREATE TABLE IF NOT EXISTS push_inbox(k TEXT PRIMARY KEY,session TEXT,body TEXT,expires INTEGER)");
  db.exec("CREATE INDEX IF NOT EXISTS inbox_session ON push_inbox(session,expires)");
  db.exec("CREATE INDEX IF NOT EXISTS inbox_expiry ON push_inbox(expires)");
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
  if(b.op==="collect"){
    const rows=db.prepare("SELECT body FROM push_inbox WHERE session=? AND expires>? AND EXISTS(SELECT 1 FROM devices WHERE session=?) ORDER BY expires LIMIT 50").all(session,Date.now(),session);
    return {items:rows.map(row=>JSON.parse(row.body))};
  }
  if(b.op==="received"){
    if(!b.failed&&typeof b.k==="string")db.prepare("DELETE FROM push_inbox WHERE session=? AND k=?").run(session,b.k);
    check(typeof b.k==="string"&&b.k.length===36);
    db.prepare("UPDATE push_status SET status=?,at=? WHERE session=? AND k=?").run(b.failed?"Ponsel gagal menampilkan notifikasi. Periksa izin.":b.background===true?"Browser menerima push saat tab tertutup dan meminta sistem menampilkan notifikasi.":"Browser telah meminta sistem menampilkan notifikasi.",Date.now(),session,b.k);
    return {};
  }
  if(b.op==="later"){
    check(db.prepare("SELECT 1 FROM devices WHERE session=?").get(session),"Aktifkan notifikasi perangkat terlebih dahulu.");
    db.prepare("DELETE FROM push_jobs WHERE session=? AND kind='test'").run(session);
    enqueue(db,session,"test",{title:"Uji latar belakang",body:"Pesan ini dikirim oleh server setelah 20 detik."},Date.now()+20000);
    return {};
  }
  if(b.op==="off"){
    db.prepare("DELETE FROM push_inbox WHERE session=?").run(session);
    db.prepare("DELETE FROM push_jobs WHERE session=?").run(session);
    db.prepare("DELETE FROM push_status WHERE session=?").run(session);
    db.prepare("DELETE FROM devices WHERE session=?").run(session);
    return {};
  }
  if(b.op==="test"){
    const row=db.prepare("SELECT * FROM devices WHERE session=?").get(session);
    check(row,"Aktifkan notifikasi di perangkat ini dahulu.");
    const k=crypto.randomUUID();
    status(db,session,k,"Mengirim uji notifikasi…");
    const result=await deliver(db,row,{k,title:"Uji notifikasi",body:"Notifikasi PasarKita diterima perangkat ini."},origin);
    check(result.ok,result.message);
    return {};
  }
  const sub=b.sub;
  check(b.op==="on"&&identity(db)&&typeof sub?.endpoint==="string"&&sub.endpoint.length<2048&&
    endpoints.test(sub.endpoint)&&!sub.endpoint.includes("..")&&
    typeof sub.keys?.auth==="string"&&/^[\w-]{22}$/.test(sub.keys.auth)&&
    typeof sub.keys.p256dh==="string"&&/^B[\w-]{86}$/.test(sub.keys.p256dh),"Langganan perangkat tidak valid.");
  const clean={wake:b.wake===true&&sub.endpoint.startsWith("https://fcm.googleapis.com/"),endpoint:sub.endpoint,keys:{auth:sub.keys.auth,p256dh:sub.keys.p256dh}};
  const existing=db.prepare("SELECT sub FROM devices WHERE session=?").get(session);
  if(existing?.sub!==JSON.stringify(clean))db.prepare("DELETE FROM push_inbox WHERE session=?").run(session);
  db.exec("DELETE FROM push_status WHERE session NOT IN (SELECT token FROM sessions)");
  db.prepare("DELETE FROM devices WHERE session=? OR session NOT IN (SELECT token FROM sessions)").run(session);
  db.prepare("INSERT OR REPLACE INTO devices VALUES(?,?,?)").run(clean.endpoint,session,JSON.stringify(clean));
  return {};
}
function status(db,session,k,message){
  db.prepare("INSERT OR REPLACE INTO push_status VALUES(?,?,?,?)").run(session,k,message,Date.now());
}
function enqueue(db,session,kind,notice,due){
  const k=crypto.randomUUID();
  db.prepare("INSERT INTO push_jobs VALUES(?,?,?,0,?,?)").run(k,session,due,kind,JSON.stringify({...notice,k}));
  status(db,session,k,kind==="test"?"Uji terjadwal. Tutup tab sekarang.":"Menunggu pengiriman.");
}
async function deliver(db,row,notice,origin){
  let code=0,stage="enkripsi";
  try{
    const sub=JSON.parse(row.sub);
    if(sub.endpoint!==row.endpoint||!endpoints.test(row.endpoint))throw Error();
    const {headers}=await vapidHeaders(sub,{...identity(db),subject:origin});
    const options={method:"POST",headers:{...headers,TTL:"300",Urgency:"high"},redirect:"manual"};
    if(sub.wake){
      // Send only a wake-up signal. The signed-in worker fetches redacted notices.
      options.headers.Topic="pasarkita_inbox";
      db.prepare("DELETE FROM push_inbox WHERE expires<=?").run(Date.now());
      db.prepare("INSERT OR REPLACE INTO push_inbox VALUES(?,?,?,?)").run(notice.k,row.session,JSON.stringify(notice),Date.now()+300000);
      db.prepare("DELETE FROM push_inbox WHERE k IN (SELECT k FROM push_inbox WHERE session=? ORDER BY expires DESC,rowid DESC LIMIT -1 OFFSET 50)").run(row.session);
    }else{
      options.body=await encryptNotification(sub,new TextEncoder().encode(JSON.stringify(notice)),{pad:false});
      options.headers["content-encoding"]="aes128gcm";
      options.headers["content-type"]="application/octet-stream";
    }
    stage="jaringan";
    const result=await fetch(row.endpoint,{...options,signal:AbortSignal.timeout(8000)});
    code=result.status;
    if([404,410].includes(code))db.prepare("DELETE FROM devices WHERE endpoint=? AND session=? AND sub=?").run(row.endpoint,row.session,row.sub);
  }catch{}
  const ok=code>=200&&code<300;
  const message=ok?"Layanan push menerima kiriman. Menunggu konfirmasi browser.":
    [404,410].includes(code)?"Langganan kedaluwarsa. Aktifkan ulang notifikasi.":
    code?"Layanan push menolak pengiriman (HTTP "+code+").":"Gagal pada tahap "+stage+".";
  db.prepare("UPDATE push_status SET status=?,at=? WHERE session=? AND k=? AND status NOT LIKE 'Browser%' AND status NOT LIKE 'Ponsel%'").run(message,Date.now(),row.session,notice.k);
  return {ok,message,retry:stage==="jaringan"&&(!code||code===429||code>=500)};
}
export const noticeKind=view=>["dm","support","orderChat"].includes(view)?"chat":
  view==="detail"?"promo":view==="orders"?"driver":"orders";
const messages={
  dm:"Ada pesan pribadi baru.",support:"Ada pesan baru dari layanan bantuan.",
  orderChat:"Ada pesan baru di chat pesanan.",orders:"Ada pesanan yang siap dijemput.",
  detail:"Ada diskon baru. Lihat produk yang sedang promo."
};
export function deviceNotice(event){
  const title=({travel:"TravelKita",dm:"Chat",support:"Bantuan",orderChat:"Chat pesanan",orders:"Tugas kurir",detail:"Promo",account:"Verifikasi",track:"Pesanan"})[event.view]||"Notifikasi";
  const body=event.view==="travel"?event.label:messages[event.view]||event.label.split(" · ")[0].split(" #PK")[0];
  return {seq:event.seq,title,body};
}
export function queuePush(db,users,events){
  const query="SELECT d.*,s.id FROM devices d JOIN sessions s ON s.token=d.session WHERE s.expires>?";
  const now=Date.now();
  const broadcast=events.has("buyer")||events.has("courier");
  const rows=broadcast?db.prepare(query).all(now):
    [...events.keys()].flatMap(target=>db.prepare(query+" AND s.id=?").all(now,Number(target.slice(1))));
  let count=0;
  for(const row of rows){
    const user=users[row.id];
    if(!user||restricted(user))continue;
    const pending=[].concat(events.get("u"+row.id)||[],events.get(user.category||"buyer")||[]);
    for(const event of pending){
      const kind=noticeKind(event.view);
      if(!user.muted?.includes(kind)){enqueue(db,row.session,kind,deviceNotice(event),now);count++}
    }
  }
  return count;
}
export async function flushPush(db,users,origin){
  const now=Date.now();
  const jobs=db.prepare("SELECT * FROM push_jobs WHERE due<=? ORDER BY due LIMIT 5").all(now);
  await Promise.all(jobs.map(async job=>{
    const remove=()=>db.prepare("DELETE FROM push_jobs WHERE k=?").run(job.k);
    const row=db.prepare("SELECT d.*,s.id FROM devices d JOIN sessions s ON s.token=d.session WHERE d.session=? AND s.expires>?").get(job.session,now);
    const user=row&&users[row.id];
    if(!user||restricted(user)||user.muted?.includes(job.kind)||now-job.due>300000)return remove();
    db.prepare("UPDATE push_jobs SET due=? WHERE k=?").run(now+30000,job.k);
    const result=await deliver(db,row,JSON.parse(job.body),origin);
    if(result.retry&&job.tries<2){
      db.prepare("UPDATE push_jobs SET due=?,tries=tries+1 WHERE k=?").run(Date.now()+(job.tries?60000:15000),job.k);
    }else remove();
  }));
}
export async function sendPush(db,users,events,origin){
  queuePush(db,users,events);
  await flushPush(db,users,origin);
}
