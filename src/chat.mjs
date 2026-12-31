import crypto from "node:crypto";
import {restricted} from "./ops.mjs";
import {imageType} from "./image.js";
import {buildPushPayload} from "@block65/webcrypto-web-push";

export function initChat(db){
  db.exec("CREATE TABLE IF NOT EXISTS dm_files(k TEXT PRIMARY KEY,sender INTEGER,recipient INTEGER,mime TEXT,body BLOB,at INTEGER)");
  db.exec("CREATE TABLE IF NOT EXISTS devices(endpoint TEXT PRIMARY KEY,session TEXT,sub TEXT)");
}
export function attachment(db,id,peer,value,check){
  const match=typeof value==="string"&&value.length<950000&&value.match(/^data:(image\/jpeg|audio\/webm|audio\/mp4);base64,([a-zA-Z0-9+/]+=*)$/);
  check(match,"Gunakan foto atau rekaman lebih kecil.");
  const [,mime,encoded]=match,body=Buffer.from(encoded,"base64");
  check(body.length>20&&body.length<=700000&&(mime==="image/jpeg"?imageType(body)===mime:mime==="audio/webm"?body.subarray(0,4).toString("hex")==="1a45dfa3":body.toString("ascii",4,8)==="ftyp"),"Lampiran tidak valid.");
  const k=crypto.randomUUID();
  db.prepare("INSERT INTO dm_files VALUES(?,?,?,?,?,?)").run(k,id,peer,mime,body,Date.now());
  return {file:k,text:mime==="image/jpeg"?"Foto":"Pesan suara"};
}
export function room(memory,s,id,b,check,db,env={}){
  const {peer,op}=b,net=s.social;
  check(Number.isSafeInteger(peer)&&peer!==id&&s.users[peer]?.verifiedAt&&!restricted(s.users[id])&&!restricted(s.users[peer]));
  const key=id+":"+peer,other=peer+":"+id;
  check(!net?.blocks?.includes(key)&&!net?.blocks?.includes(other),"Percakapan diblokir.");
  const list=(net?.messages||[]).filter(m=>m.from===peer&&m.to===id||m.to===peer&&m.from===id);
  if(op==="file"){
    const file=db.prepare("SELECT * FROM dm_files WHERE k=? AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))").get(String(b.file),id,peer,peer,id);
    check(file,"Lampiran tidak tersedia.");
    return {src:"data:"+file.mime+";base64,"+Buffer.from(file.body).toString("base64")};
  }
  const now=Date.now();
  for(const [k,v] of memory)if(now-v.at>3600000)memory.delete(k);
  const me=memory.get(key)||{},them=memory.get(other)||{};
  if(op==="end"){delete me.signal;delete them.signal;return {}}
  if(op==="ice"){
    check(list.some(m=>m.from===id)&&list.some(m=>m.from===peer)&&now-them.at<12000,"Saling kirim pesan dan buka chat yang sama sebelum menelepon.");
    const iceServers=[{urls:"stun:stun.l.google.com:19302"}];
    if(env.TURN_SECRET&&/^turns?:/.test(env.TURN_URL)){
      const username=Math.floor(now/1000)+1800+":"+id;
      iceServers.push({urls:env.TURN_URL,username,credential:crypto.createHmac("sha1",env.TURN_SECRET).update(username).digest("base64")});
    }
    return {iceServers};
  }
  if(op==="signal"){
    check(list.some(m=>m.from===id)&&list.some(m=>m.from===peer)&&now-them.at<12000,"Kedua pihak perlu saling berkirim pesan dan membuka chat.");
    check(["offer","answer"].includes(b.type)&&typeof b.sdp==="string"&&b.sdp.length<24000&&!/m=(video|application)/i.test(b.sdp));
    if(b.type==="answer")check(them.signal?.type==="offer"&&now-them.signal.at<45000);
    me.signal={type:b.type,sdp:b.sdp,at:now};
  }else check(op==="pulse");
  me.at=now;me.typing=!!b.typing;memory.set(key,me);
  if(!list.length)return {list};
  if(op==="pulse"&&b.seen){
    const pos=list.findIndex(m=>m.to===id&&m.mid===b.seen);
    if(pos>=0){
      let changed=false;
      for(const m of list.slice(0,pos+1))if(m.to===id&&!m.seen){m.seen=now;changed=true}
      if(changed)db.prepare("UPDATE market SET data=? WHERE id=1").run(JSON.stringify(s));
    }
  }
  return {calling:!!me.signal,list:list.slice(-250),last:them.at,online:now-them.at<12000,typing:now-them.at<5500&&them.typing,
    signal:now-them.signal?.at<45000?them.signal:undefined};
}
export function pushKey(env){
  return env.VAPID_PRIVATE_KEY&&env.VAPID_SUBJECT&&env.VAPID_PUBLIC_KEY||"";
}
export function subscribe(db,session,b,check){
  const sub=b.sub;
  if(b.off){db.prepare("DELETE FROM devices WHERE session=?").run(session);return {}}
  check(typeof sub?.endpoint==="string"&&/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com)\/[-_A-Za-z0-9.:/]+$/.test(sub.endpoint)&&JSON.stringify(sub).length<4096&&sub.keys?.auth&&sub.keys?.p256dh,"Layanan push perangkat tidak didukung.");
  db.prepare("DELETE FROM devices WHERE session=? OR session NOT IN (SELECT token FROM sessions)").run(session);
  db.prepare("INSERT OR REPLACE INTO devices VALUES(?,?,?)").run(sub.endpoint,session,JSON.stringify(sub));
  return {};
}
export async function notify(db,env,recipients){
  await Promise.allSettled([...recipients].flatMap(uid=>db.prepare("SELECT d.* FROM devices d JOIN sessions s ON s.token=d.session WHERE s.id=? AND s.expires>? LIMIT 5").all(uid,Date.now()).map(async row=>{
    const sub=JSON.parse(row.sub);
    const payload=await buildPushPayload({data:"Ada pembaruan di PasarKita",options:{ttl:120}},sub,{subject:env.VAPID_SUBJECT,publicKey:env.VAPID_PUBLIC_KEY,privateKey:env.VAPID_PRIVATE_KEY});
    const r=await fetch(row.endpoint,{...payload,redirect:"error",signal:AbortSignal.timeout(6000)});
    if([404,410].includes(r.status))db.prepare("DELETE FROM devices WHERE endpoint=?").run(row.endpoint);
  })));
}
