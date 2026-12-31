import crypto from "node:crypto";
import {restricted} from "./ops.mjs";
import {imageType} from "./image.js";

export function initChat(db){
  db.exec("CREATE TABLE IF NOT EXISTS dm_files(k TEXT PRIMARY KEY,sender INTEGER,recipient INTEGER,mime TEXT,body BLOB,at INTEGER)");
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

// Sockets carry a refresh hint only. Contents still require a session on /api.
export function chatSocket(ctx,db,request,url,sha){
  const deny=()=>new Response("Tidak tersedia",{status:403});
  if(request.method!=="GET"||request.headers.get("Upgrade")?.toLowerCase()!=="websocket"||
     request.headers.get("Origin")!==url.origin)return deny();
  const cookie=url.protocol==="https:"?"__Host-pasar":"pasar2";
  const token=request.headers.get("Cookie")?.split(/; */).find(x=>x.startsWith(cookie+"="))?.slice(cookie.length+1);
  if(!token)return deny();
  const session=sha(token);
  const row=db.prepare("SELECT id FROM sessions WHERE token=? AND expires>?").get(session,Date.now());
  if(!row)return deny();
  const tag="chat:"+row.id;
  if(ctx.getWebSockets(tag).length>=6)return deny();
  const [client,server]=Object.values(new WebSocketPair());
  ctx.acceptWebSocket(server,[tag]);
  server.serializeAttachment({session});
  return new Response(null,{status:101,webSocket:client});
}
export function wakeChat(ctx,db,uid){
  for(const socket of ctx.getWebSockets?.("chat:"+uid)||[]){
    try{
      const {session}=socket.deserializeAttachment();
      if(db.prepare("SELECT id FROM sessions WHERE token=? AND id=? AND expires>?").get(session,uid,Date.now()))socket.send("refresh");
      else socket.close(1000);
    }catch{}
  }
}
