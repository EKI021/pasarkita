import {fleet} from "./fleet.mjs";
import {travelPrice,travelRates,setTravelRates,travelSearch,roadQuote,saveQuote} from "./routes.mjs";
import {initTravel,travel,travelView} from "./travel.mjs";
import {initChat,attachment,room,chatSocket,wakeChat} from "./chat.mjs";
import {initPush,pushAction,queuePush,flushPush,noticeKind,deviceNotice} from "./push.mjs";
import {track,sendSOS,gpsKey} from "./tracking.mjs";
import {factor,initOps,restricted,report,operate,overview} from "./ops.mjs";

import {snapshot,media as cloudMedia} from "./cloud.mjs";
import {setupReview,review,blocked,partner} from "./review.mjs";
import {merchant,requiresBank,schedule,accepting} from "./kitchen.mjs";
import {publish,nearby,editProduct,pendingProducts} from "./commerce.mjs";
import {places} from "./places.mjs";
import { delivery, visibleOrders, receiver } from "./delivery.mjs";
import { connect } from "cloudflare:sockets";
import { sendGmail } from "./gmail.mjs";
import { DurableObject } from "cloudflare:workers";
import crypto from "node:crypto";
import { promisify } from "node:util";
import config from "./auth-config.js";
import otpFactory from "./otp.js";
import social from "./social.js";
import { imageType } from "./image.js";
import { verifyGoogle } from "./google.mjs";
import { openDb } from "./db.mjs";

const categories = ["buyer", "seller", "courier", "food","travelDriver"];
const now = Date.now, ttl = 8 * 3600000;
function validatePassword(password){
  check(typeof password==="string"&&password.length<=128&&
            [...password.trim()].length >= 6 &&
              /\p{Lu}/u.test(password) && /\p{Ll}/u.test(password) &&
              /[0-9]/.test(password) && /[\p{P}\p{S}]/u.test(password),
            "Gunakan 6–128 karakter dengan huruf besar, huruf kecil, angka, dan simbol.",
          );
}
const derive = promisify(crypto.scrypt);
const sha = (v) => crypto.createHash("sha256").update(v).digest("hex");
const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Strict-Transport-Security": "max-age=31536000",
};

const check = (ok, msg = "Tindakan tidak tersedia") => {
  if (!ok) throw Object.assign(new Error(msg), { safe: true });
};
const str = (v, n = 100) => {
  check(
    typeof v === "string" && v.trim() && v.length <= n,
    "Periksa kembali isian",
  );
  return v.trim();
};
const user = (name) => ({ name, shop: "", address: "", cart: {}, fav: [] });

export class Market extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const db = (this.db = openDb(ctx));
    db.exec("CREATE TABLE IF NOT EXISTS market(id integer primary key,data text);CREATE TABLE IF NOT EXISTS images(id integer primary key, photo blob);CREATE TABLE IF NOT EXISTS registrations(email TEXT PRIMARY KEY, profile TEXT NOT NULL, expires INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS moments(key TEXT PRIMARY KEY, video INTEGER, size INTEGER);CREATE TABLE IF NOT EXISTS moment_chunks(key TEXT, n INTEGER, data BLOB, PRIMARY KEY(key,n));CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, id INTEGER, expires INTEGER);CREATE TABLE IF NOT EXISTS limits(k TEXT PRIMARY KEY, expires INTEGER, n INTEGER)");
    db.prepare("insert or ignore into market values(1,?)").run(
      JSON.stringify({ version: 2, users: [], products: [], orders: [] }),
    );
    db.exec("CREATE TABLE IF NOT EXISTS delivery_photos(order_id INTEGER PRIMARY KEY, photo BLOB NOT NULL)");
    db.exec("CREATE INDEX IF NOT EXISTS active_sessions ON sessions(id,expires)");
    db.exec("CREATE TABLE IF NOT EXISTS notices(seq INTEGER PRIMARY KEY AUTOINCREMENT,audience TEXT,label TEXT,view TEXT,ref INTEGER,time INTEGER)");
    db.exec("CREATE INDEX IF NOT EXISTS notices_by_user ON notices(audience,seq)");
    db.exec("CREATE TABLE IF NOT EXISTS resets(uid INTEGER PRIMARY KEY, digest TEXT UNIQUE, expires INTEGER)");
    db.exec("CREATE TABLE IF NOT EXISTS fleet_sos(id INTEGER PRIMARY KEY AUTOINCREMENT,driver INTEGER,kind TEXT,job INTEGER,at INTEGER,closed INTEGER,actor INTEGER)");
    db.exec("CREATE INDEX IF NOT EXISTS fleet_sos_open ON fleet_sos(closed,id)");
    this.config43=env;initOps(db);initPush(db);initChat(db);initTravel(db);
    this.policy=setupReview(db,env);
    this.supportEmail=(env.SUPPORT_EMAIL||"opasarkita@gmail.com").trim().toLowerCase();
    this.resetOrigin=new URL(env.RESET_ORIGIN||"https://pasarkita.myskill.workers.dev").origin;
    this.resetMail=sendGmail.bind(null,connect);
    this.mail = config(env);
    this.placesKey=env.GOOGLE_PLACES_API_KEY;
    this.otp = otpFactory(db, this.mail, sendGmail.bind(null, connect));
  }

  async schedulePush(){
    const storage=this.ctx.storage;
    if(!storage.setAlarm)return;
    const alarm=await storage.getAlarm();
    const due=this.db.prepare("SELECT MIN(due) AS due FROM push_jobs").get()?.due;
    if(due!=null&&(alarm==null||due<alarm))await storage.setAlarm(Math.max(now()+50,due));
  }

  async alarm(){
    const db=this.db;
    this.ctx.storage.transactionSync(()=>{
      const expired=db.prepare("SELECT uid FROM partner_files WHERE expires<=?").all(now());
      if(!expired.length)return;
      const state=JSON.parse(db.prepare("SELECT data FROM market WHERE id=1").get().data);
      for(const {uid} of expired){
        db.prepare("DELETE FROM partner_files WHERE uid=?").run(uid);
        if(state.users[uid]?.review==="pending")state.users[uid].review="required";
      }
      db.prepare("UPDATE market SET data=? WHERE id=1").run(JSON.stringify(state));
    });
    if(db.prepare("SELECT uid FROM partner_files LIMIT 1").get())await this.ctx.storage.setAlarm(now()+3600000);
    if(db.prepare("SELECT k FROM push_jobs WHERE due<=? LIMIT 1").get(now())){
      const {users}=JSON.parse(db.prepare("SELECT data FROM market WHERE id=1").get().data);
      await flushPush(db,users,this.resetOrigin);
    }
    await this.schedulePush();
  }

  webSocketMessage(socket){socket.close(1008,"Read only")}
  webSocketClose(socket){socket.close(1000)}
  webSocketError(socket){socket.close(1011)}
  async fetch(request) {
    const url = new URL(request.url);
    if(url.pathname==="/chat-live")return chatSocket(this.ctx,this.db,request,url,sha);
    if (url.pathname.startsWith("/photos/")) return this.photo(url.pathname.slice(8));
    if (url.pathname.startsWith("/moments/")) return this.moment(url.pathname.slice(9), request);
    if (url.pathname !== "/api" || request.method !== "POST") return new Response("Not found", { status: 404 });
    return this.api(request, url);
  }

  async photo(id) {
    if(!/^-?\d+$/.test(id))return new Response(null,{status:404});
    const product=JSON.parse(this.db.prepare("SELECT data FROM market WHERE id=1").get().data).products[Number(id)];
    if(product?.hidden||product?.deleted)return new Response(null,{status:404});
    const row = this.db.prepare("select photo from images where id=?").get(id);
    if (!row) return new Response("Not found", { status: 404 });
    const data = await cloudMedia(this.config43.MEDIA,"images",Buffer.from(row.photo));
    return new Response(data, { headers: { ...SECURITY, "Content-Type": imageType(data) || "application/octet-stream" } });
  }

  async moment(key, request) {
    const posts=JSON.parse(this.db.prepare("SELECT data FROM market WHERE id=1").get().data).social?.posts;
    if(posts?.some(p=>p.key===key&&p.hidden))return new Response(null,{status:404});
    const row = this.db.prepare("SELECT * FROM moments WHERE key=?").get(key);
    if (!row) return new Response("Not found", { status: 404 });
    const size = row.size;
    let start = 0, end = size - 1, status = 200;
    const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
    if (m && (m[1] || m[2])) {
      start = m[1] ? +m[1] : Math.max(0, size - +m[2]);
      if (m[1] && m[2]) end = Math.min(+m[2], size - 1);
      if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
      status = 206;
    }
    const chunks = this.db
      .prepare("SELECT n,data FROM moment_chunks WHERE key=? AND n BETWEEN ? AND ? ORDER BY n")
      .all(key, Math.floor(start / 1048576), Math.floor(end / 1048576));
    const from = start - chunks[0].n * 1048576;
    const buffers=await Promise.all(chunks.map(c=>cloudMedia(this.config43.MEDIA,"moments/"+key,Buffer.from(c.data))));
    const data=Buffer.concat(buffers).subarray(from,from+end-start+1);
    const headers = {
      ...SECURITY,
      "Content-Type": row.video ? "video/mp4" : imageType(data) || "image/jpeg",
      "Accept-Ranges": "bytes",
    };
    if (status === 206) headers["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
    return new Response(data, { status, headers });
  }

  async api(request, url) {
    const db = this.db, ctx = this.ctx, otp = this.otp, mail = this.mail;
    const secure = url.protocol === "https:";
    const cookie = secure ? "__Host-pasar" : "pasar2",
      opts = { secure, httpOnly: true, sameSite: "Lax", path: "/" };
    const headers = new Headers({ ...SECURITY, "Cache-Control": "no-store", "Content-Type": "application/json" });
    let code = 200;
    const setCookie = (name, value, maxAge) =>
      headers.append("Set-Cookie", name + "=" + value + "; Path=/; HttpOnly; SameSite=Lax" + (secure ? "; Secure" : "") + "; Max-Age=" + maxAge);
    const res = {
      status(c) { code = c; return this; },
      json(v) { return new Response(JSON.stringify(v), { status: code, headers }); },
      cookie(name, value) { setCookie(name, value, ttl / 1000); },
      clearCookie(name) { setCookie(name, "", 0); },
    };
    const req = {
      ip: request.headers.get("cf-connecting-ip") || "lokal",
      headers: { cookie: request.headers.get("cookie") },
    };
    const limit = (key, max, ms = 60000) => {
      let c = db.prepare("SELECT * FROM limits WHERE k=? AND expires>?").get(key, now());
      c = c ? { end: c.expires, n: c.n + 1 } : { end: now() + ms, n: 1 };
      db.prepare("INSERT OR REPLACE INTO limits VALUES(?,?,?)").run(key, c.end, c.n);
      return c.n <= max;
    };
    if (
      !(request.headers.get("content-type") || "").startsWith("application/json") ||
      request.headers.get("x-pasar") !== "1" ||
      request.headers.get("origin") !== url.origin ||
      request.headers.get("sec-fetch-site") === "cross-site"
    )
      return res.status(403).json({ error: "Permintaan ditolak" });
    if (!limit("ip:" + req.ip, 240))
      return res.status(429).json({ error: "Coba lagi dalam satu menit" });
    let parsed;
    try {
      if (+request.headers.get("content-length") > 14 * 1048576) throw 413;
      const text = await request.text();
      if (text.length > 14 * 1048576) throw 413;
      parsed = JSON.parse(text || "{}");
    } catch (e) {
      return res.status(e === 413 ? 413 : 400).json({ error: "Periksa format atau ukuran data" });
    }
    req.body = parsed;
    db.prepare("DELETE FROM sessions WHERE expires<=?").run(now());
    db.prepare("DELETE FROM limits WHERE expires<=?").run(now());
    const read = () => JSON.parse(db.prepare("select data from market where id=1").get().data);
    const expireRegistrations = () => db.prepare("DELETE FROM registrations WHERE expires<=?").run(now());
const pendingRegistration = (email) => {
  const row = db
    .prepare("SELECT profile FROM registrations WHERE email=? AND expires>?")
    .get(email, now());
  return row ? JSON.parse(row.profile) : null;
};
async function beginActivation(profile, res) {
  const { email } = profile;
  check(
    !read().users.some((u) => u.email === email),
    "Akun sudah aktif. Silakan masuk.",
  );
  expireRegistrations();
  const expires = now() + 86400000;
  db.prepare("INSERT OR IGNORE INTO registrations VALUES(?,?,?)").run(
    email,
    JSON.stringify(profile),
    expires,
  );
  const current = pendingRegistration(email);
  check(
    current && current.hash === profile.hash,
    "Ada pendaftaran tertunda. Gunakan email dan kata sandi sebelumnya di menu Masuk.",
  );
  let error = "Layanan pengiriman email belum dikonfigurasi.";
  if (mail.providers.email) {
    try {
      return res.json(await otp.send(current));
    } catch (e) {
      if (e.status !== 503) throw e;
      error = e.message;
    }
  }
  return res.status(202).json({
    pending: true,
    email,
    expires: db
      .prepare("SELECT expires FROM registrations WHERE email=?")
      .get(email).expires,
    error,
  });
}
    try {
      const { providers } = mail,
        { googleId } = providers;
      const b = req.body,
        a = b?.action;
      check(
        b &&
          !Array.isArray(b) &&
          (!a ||
            "travel room noticePref mobilePush tracking sos report developer applyPartner hours editProfile revokeOthers privacy sound discount deleteProduct nearby forgot reset google verify resend login register logout address places shop kitchen fav cart product stock pickup dispatch quote pay approve reject availability driverSettings decline arrive claim delivered proof settle checkout chat cancel step review social"
              .split(" ")
              .includes(a)),
      );
      const token = req.headers.cookie
        ?.split(/; */)
        .find((t) => t.startsWith(cookie + "="))
        ?.slice(cookie.length + 1);
      const current = () => {
        const row = token && db.prepare("SELECT id FROM sessions WHERE token=? AND expires>?").get(sha(token), now());
        return row ? row.id : null;
      };
      let id = current(),
        auth = ["google", "verify", "resend", "login", "register"].includes(a),
        email,
        salt,
        digest,
        photo;
      if(a==="forgot"){
        const address=str(b.email,254).toLowerCase();
        check(mail.smtp&&this.resetOrigin.startsWith("https://"),"Layanan email belum tersedia.");
        check(limit("forgot:"+req.ip,10,900000),"Tunggu sebelum mencoba kembali.");
        const uid=read().users.findIndex(x=>x.email===address&&x.verifiedAt);
        const allowed=limit("recovery:"+sha(address),3,900000);
        db.prepare("DELETE FROM resets WHERE expires<=?").run(now());
        if(uid>=0&&allowed){
          const secret=crypto.randomBytes(32).toString("hex");
          db.prepare("INSERT OR REPLACE INTO resets VALUES(?,?,?)").run(uid,sha(secret),now()+900000);
          const text="Buka tautan ini untuk mengatur ulang kata sandi PasarKita. Berlaku 15 menit dan hanya sekali pakai.\n\n"+this.resetOrigin+"/#reset="+secret+"\n\nJangan bagikan tautan ini. Abaikan jika Anda tidak meminta perubahan.";
          ctx.waitUntil(this.resetMail(mail,address,text,true).catch(()=>console.warn("Pengiriman email reset gagal")));
        }
        return res.json({sent:true});
      }
      if(a==="reset"){
        const invalid="Tautan tidak berlaku atau sudah kedaluwarsa. Minta tautan baru.";
        check(limit("reset:"+req.ip,15,900000)&&typeof b.token==="string"&&/^[a-f0-9]{64}$/.test(b.token),invalid);
        const lookup=()=>db.prepare("SELECT uid FROM resets WHERE digest=? AND expires>?").get(sha(b.token),now());
        check(lookup(),invalid);
        validatePassword(b.password);
        const salt=crypto.randomUUID();
        const hash=(await derive(b.password,salt,64,{N:16384,r:8,p:5,maxmem:32*1024*1024})).toString("hex");
        ctx.storage.transactionSync(()=>{
          const row=lookup(),state=read();
          check(row&&state.users[row.uid]?.verifiedAt,invalid);
          Object.assign(state.users[row.uid],{salt,hash});
          db.prepare("UPDATE market SET data=? WHERE id=1").run(JSON.stringify(state));
          db.prepare("DELETE FROM sessions WHERE id=?").run(row.uid);
          db.prepare("DELETE FROM resets WHERE uid=?").run(row.uid);
        });
        return res.json({changed:true});
      }
      if (a && !auth && a !== "logout" && id === null)
        return res.status(401).json({ error: "Silakan masuk kembali" });
      if(["cart","fav","address","quote","checkout"].includes(a)&&["seller","food","courier","travelDriver"].includes(read().users[id]?.category))
        return res.status(403).json({error:"Gunakan akun pembeli untuk berbelanja."});
      if(a==="room"){
        check(limit("room:"+id,100),"Tunggu sebentar.");
        const data=room(this.chatMemory??=new Map(),read(),id,b,check,db,this.config43);
        if(b.op==="signal"||b.op==="end")wakeChat(ctx,db,b.peer);
        return res.json(data);
      }
      if(a==="mobilePush"){
        check(!restricted(read().users[id])&&limit((["received","collect"].includes(b.op)?"receipt:":"push:")+id,["received","collect"].includes(b.op)?90:20),"Akses dibatasi. Tunggu sebentar.");
        const result=await pushAction(db,sha(token),b,check,this.resetOrigin);
        if(b.op==="later")await this.schedulePush();
        return res.json(result);
      }
      if(a==="tracking"){
        check(limit("tracking:"+id,40),"Tunggu sebentar sebelum memperbarui GPS.");
        return res.json(track(this.livePins??=new Map(),read(),id,b,check,now(),db));
      }
      if(a==="proof"){
        const order=read().orders.find(o=>o.id===b.id);
        check(order?.handoff?.photo && [order.owner,order.buyer,order.courier].includes(id),"Bukti tidak tersedia.");
        const data=Buffer.from(db.prepare("SELECT photo FROM delivery_photos WHERE order_id=?").get(b.id).photo);
        return res.json({img:"data:"+imageType(data)+";base64,"+data.toString("base64")});
      }
      if(a==="travel"&&["search","route"].includes(b.op)){
        const passenger=read().users[id];
        check(passenger.category==="buyer"&&!restricted(passenger),"Khusus penumpang.");
        check(limit("route:"+id,b.op==="route"?25:45)&&limit("routes:total",120),"Tunggu sebentar sebelum mencari lagi.");
        if(b.op==="search")return res.json(await travelSearch(b,check,str));
        const route=await roadQuote(b,this.config43,check,str,()=>limit("osrm:backup",1,1000));
        check(current()===id);
        return res.json(saveQuote(db,id,{...route,...travelPrice(route.meters,read().travelRates)}));
      }
      if(a==="places"){
        const user=read().users[id];
        if(!merchant(user)||!user.shop)return res.status(403).json({error:"Khusus pemilik toko."});
        check(this.placesKey,"Pencarian belum aktif.");
        check(limit("places:"+id,35)&&limit("places:total",120),"Tunggu satu menit sebelum mencari lagi.");
        return res.json(await places(this.placesKey,b,check));
      }
      let activation;
      if (a === "resend") {
        if (!limit("resend:" + req.ip, 12, 600000))
          return res.status(429).json({ error: "Tunggu 10 menit." });
        return res.json(await otp.resend(b.challenge));
      }
      if (a === "google") {
        check(googleId, "Pendaftaran Google belum tersedia.");
        check(
          limit("google:" + req.ip, 30, 600000),
          "Coba lagi dalam 10 menit.",
        );
        const registering = b.intent === "register";
        check(
          registering ? categories.includes(b.category) : b.intent === "login",
          "Pilih jenis akun terlebih dahulu.",
        );
        let claims;
        try {
          claims = await verifyGoogle(str(b.credential, 8192), googleId);
        } catch {
          check(false, "Verifikasi Google gagal. Coba lagi.");
        }
        check(
          claims?.email_verified === true && claims.sub && claims.email,
          "Google belum memverifikasi email ini.",
        );
        email = str(claims.email, 254).toLowerCase();
        check(
          email.endsWith("@gmail.com") || claims.hd,
          "Gunakan Gmail atau akun Google Workspace terverifikasi.",
        );
        activation = {
          googleSub: str(claims.sub, 255),
          email,
          name: String(claims.name || email.split("@")[0]).slice(0, 40),
          category: b.category,
            goodsOnly: b.category==="seller",
        };
      } else if (a === "verify") {
        activation = otp.verify(b.challenge, b.code);
        email = activation.email;
      } else if (auth) {
        email = str(b.email, 254).toLowerCase();
        if (providers.practice)
          check(
            email.endsWith("@example.test"),
            "Mode latihan hanya menerima alamat @example.test.",
          );
        check(
          /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email) &&
            typeof b.password === "string" &&
            b.password.length > 0 &&
            b.password.length <= 128,
          "Masukkan email dan kata sandi yang valid.",
        );
        if (a === "register")
          validatePassword(b.password);
        if (
          !limit("auth:" + req.ip, 20, 600000) ||
          !limit("mail:" + email, 8, 600000)
        )
          return res.status(429).json({ error: "Coba lagi setelah 10 menit" });
        const pending = pendingRegistration(email);
        salt =
          read().users.find((x) => x.email === email)?.salt ||
          pending?.salt ||
          crypto.randomUUID();
        digest = await derive(b.password, salt, 64, {
          N: 16384,
          r: 8,
          p: 5,
          maxmem: 32 * 1024 * 1024,
        });
        const existing = read().users.find((x) => x.email === email);
        if (a === "register") {
          check(categories.includes(b.category), "Pilih jenis akun");
          check(!existing, "Email telah terdaftar. Silakan masuk.");
          const profile = {
            name: str(b.name, 40),
            email,
            salt,
            hash: digest.toString("hex"),
            category: b.category,
            goodsOnly: b.category==="seller",
          };
          if (pending)
            check(
              pending.category === b.category,
              "Pilih jenis akun semula untuk melanjutkan. Gunakan email berbeda untuk akun lain.",
            );
          return await beginActivation(profile, res);
        }
        if (
          !existing &&
          pending &&
          crypto.timingSafeEqual(Buffer.from(pending.hash, "hex"), digest)
        )
          return await beginActivation(pending, res);
        check(
          existing?.hash &&
            crypto.timingSafeEqual(Buffer.from(existing.hash, "hex"), digest),
          "Email atau kata sandi salah",
        );
        if (!existing.verifiedAt)
          return res.json(await otp.send({ email, legacy: true }));
      }
      if (a === "product") {
        const seller = read().users[id];
        check(merchant(seller) && seller.shop, "Gunakan akun penjual dengan toko aktif.");
        check(["string","number"].includes(typeof b.cat) && /^(?:[0-9]|1[01])$/.test(b.cat), "Pilih kategori produk.");
        check(
            typeof b.img === "string" &&
            /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(b.img),
          "Pilih foto JPG, PNG atau WebP",
        );
        let raw = Buffer.from(b.img.split(",")[1], "base64");
        check(raw.length <= 1800000, "Batas foto 1,8 MB");
        check(imageType(raw), "Foto tidak valid");
        photo = raw;
        check(current() === id, "Sesi berakhir. Silakan masuk kembali.");
      }
      let media;
      if(a==="social" && b.op==="publish"){
        check(limit("media:"+id,10,600000),"Tunggu sebelum mengunggah lagi.");
        media=await social.upload(b.media,check);
        check(current()===id);
      }

      const env=this.config43;
      const monitor=state=>({...fleet(db,state,b,now(),this.livePins),
        sos:db.prepare("SELECT id,driver,kind,job,at FROM fleet_sos WHERE closed IS NULL ORDER BY id LIMIT 50").all()});
      if(a==="developer"){
        const actor=read().users[id];
        check(this.policy.admin(actor,id)&&this.policy.valid(b.secret),"Akses developer ditolak.");
        check(limit("dev:"+id,100),"Tunggu sebentar.");
        if(!db.prepare("SELECT actor FROM factor WHERE actor=? AND session=? AND until>?").get(id,sha(token+env.DEVELOPER_TOTP),now())){
          check(!["fleet","driverRoute","ackSOS"].includes(b.op),"Sesi berakhir. Masukkan kode Authenticator baru.");
          check(limit("totp:"+id,6),"Tunggu sebelum mencoba kode baru.");
        }
        factor(db,env,id,token,b.code,check);
        if(b.op==="fleet")return res.json(monitor(read()));
        if(b.op==="ackSOS"){
          check(Number.isSafeInteger(b.alert));
          db.prepare("UPDATE fleet_sos SET closed=?,actor=? WHERE id=? AND closed IS NULL").run(now(),id,b.alert);
          return res.json({saved:true});
        }
        if(b.op==="driverRoute"){
          check(limit("fleetRoute:"+id,12)&&limit("osrm:fleet",1,1000),"Tunggu sebelum meminta rute berikutnya.");
          const locate=()=>monitor(read()).drivers.find(x=>x.id===b.driver)?.jobs.find(j=>j.id===b.job&&j.service===b.serviceId)?.gps;
          const g=locate();
          check(g&&g.age<20000,"GPS belum diperbarui.");
          const route=await roadQuote({start:g.pin,finish:g.target,origin:"Driver",destination:"Tujuan"},env,check,str,()=>limit("osrm:backup",1,1000));
          check(current()===id&&locate()?.target===g.target&&db.prepare("SELECT actor FROM factor WHERE actor=? AND session=? AND until>?").get(id,sha(token+env.DEVELOPER_TOTP),now()),"Sesi atau tujuan berubah.");
          return res.json({path:route.path,meters:route.meters,seconds:route.seconds,traffic:route.traffic});
        }
        check(!["fund","reconcile"].includes(b.op),"Setoran dilakukan langsung antara toko dan kurir.");
        if(b.op==="checkpoint"){
          const bookmark=await ctx.storage.getCurrentBookmark();
          db.prepare("INSERT INTO review_log(actor,subject,event,at) VALUES(?,?,?,?)").run(id,id,"Titik pemulihan",now());
          return res.json({bookmark});
        }
      }
      if(a==="report")check(limit("report:"+id,5),"Coba lagi nanti.");
      if(a==="applyPartner"){
        check(limit("kyc:"+id,4,600000),"Tunggu sebelum mengajukan ulang.");
        if(ctx.storage.getAlarm&&await ctx.storage.getAlarm()==null)await ctx.storage.setAlarm(now()+3600000);
        check(current()===id);
      }
      // No await between BEGIN and COMMIT. Re-read state after password/image processing.
      let s, users, products, orders, u, community, quote, active;

      let queued=0;
      const lastNotice=a&&ctx.storage.setAlarm?db.prepare("SELECT MAX(seq) AS seq FROM notices").get().seq||0:null;
      ctx.storage.transactionSync(() => {
      const commit=()=>{
      s = read();
      ({ users, products, orders } = s);
      if (auth) {
        id = users.findIndex((x) => x.email === email);
        if (a === "google") {
          const linked = users.findIndex(
            (x) => x.googleSub === activation.googleSub,
          );
          if (linked >= 0) {
            check(
              users[linked].verifiedAt && users[linked].email === email,
              "Email Google berubah. Hubungi pengelola.",
            );
            id = linked;
          } else {
            check(
              id === -1,
              "Email terdaftar dengan kata sandi. Gunakan metode masuk semula.",
            );
            check(
              b.intent === "register",
              "Akun Google belum terdaftar. Pilih Daftar dan jenis akun.",
            );
            id =
              users.push({
                ...user(activation.name),
                ...activation,
              ...(partner(activation)?{review:"required"}:{}),
                verifiedAt: now(),
              }) - 1;
          }
        } else if (activation?.legacy) {
          check(id >= 0 && !users[id].verifiedAt);
          users[id].verifiedAt = now();
          users[id].category = users[id].shop ? "seller" : "buyer";
        } else if (activation) {
          check(id === -1, "Email telah aktif. Silakan masuk.");
          id =
            users.push({
              ...user(activation.name),
              ...activation,
              ...(partner(activation)?{review:"required"}:{}),
              verifiedAt: now(),
            }) - 1;
        } else check(id >= 0 && users[id].verifiedAt);
      }
      if (auth)
        db.prepare("DELETE FROM registrations WHERE email=?").run(email);
      if (a === "logout") id = null;
      u = users[id] || user("Masuk");
      check(!restricted(u),"Akun dibatasi. Hubungi pengelola.");
      if(a==="sos"){
        check(limit("sos:"+id,5),"SOS terlalu sering. Hubungi layanan darurat setempat.");
        sendSOS(db,s,id,b,this.policy,check,now());
        quote={sent:true};return;
      }
      if(a==="travel"&&b.op==="request")check(limit("travel:"+id,5),"Tunggu sebentar sebelum memesan kembali.");
      if(a==="travel"||a==="claim")travel(db,s,id,b,check,str);
      if(a==="report")report(db,s,id,b,check,str);
      if(a==="developer"&&b.op==="travelRates"){
        setTravelRates(db,s,id,b,check);
        db.prepare("UPDATE market SET data=? WHERE id=1").run(JSON.stringify(s));
        quote={saved:true};return;
      }
      if(a==="developer"&&["ban","suspend","restore","hide","release","resolve"].includes(b.op)){
        quote=operate(db,s,b,check,(target,event)=>db.prepare("INSERT INTO review_log(actor,subject,event,at) VALUES(?,?,?,?)").run(id,target,event,now()),this.policy);
        db.prepare("UPDATE market SET data=? WHERE id=1").run(JSON.stringify(s));return;
      }
      if(a==="developer"||a==="applyPartner"){
        quote=review({db,s,id,b,policy:this.policy,check,str});
        if(a==="developer"&&b.op==="list")Object.assign(quote,overview(db,s,b),{fleet:monitor(s),travelRates:travelRates(s.travelRates)});
        if(quote)return;
      }
      if(blocked(u))check(!["product","stock","discount","claim"].includes(a)&&
        !(a==="availability"&&b.online)&&!(a==="kitchen"&&b.open),"Selesaikan verifikasi mitra di Akun saya.");
      const p = products[b.id];
      if(p?.hidden)check(!["discount","fav"].includes(a),"Produk sedang ditinjau.");
      if(a==="cart"&&b.delta===1)check(!p?.hidden&&!blocked(users[p?.owner]),"Mitra belum disetujui.");
      if(a==="revokeOthers"){
        db.prepare("DELETE FROM sessions WHERE id=? AND token<>?").run(id,sha(token));
      }
      if(a==="privacy"){
        check(typeof b.invites==="boolean");
        u.invites=b.invites;
      }
      if(a==="editProfile"){
        const name=str(b.name,50);
        check(!/[<>\u0000-\u001f\u202a-\u202e\u2066-\u2069]/u.test(name),"Periksa nama tampilan.");
        check(!b.removeAvatar||b.removeAvatar===true&&!b.img);
        if(b.img){
          check(typeof b.img==="string"&&b.img.length<400000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(b.img),"Foto tidak valid.");
          const raw=Buffer.from(b.img.split(",")[1],"base64");
          check(imageType(raw)==="image/jpeg","Gunakan foto JPEG.");
          db.prepare("INSERT OR REPLACE INTO images VALUES(?,?)").run(-id-1,raw);
          u.avatar="/photos/"+(-id-1)+"?v="+now();
        }else if(b.removeAvatar){
          db.prepare("DELETE FROM images WHERE id=?").run(-id-1);
          delete u.avatar;
        }
        u.name=name;
      }
      if(a==="noticePref"){
        check(["chat","promo","orders","driver"].includes(b.kind)&&typeof b.enabled==="boolean");
        const muted=new Set(u.muted||[]);
        if(b.enabled)muted.delete(b.kind);else muted.add(b.kind);
        u.muted=[...muted];
      }
      if(a==="sound"){check(typeof b.enabled==="boolean");u.sound=b.enabled;}
      if(a==="nearby"){
        check(u.category==="buyer");
        quote={shops:nearby(users,b.position,check)};
        return;
      }
      if (["cart", "fav", "stock","discount","deleteProduct"].includes(a))
        check(Number.isSafeInteger(b.id) && p && !p.deleted,"Produk tidak tersedia.");
      active=merchant(u)?pendingProducts(orders,id):null;
      const promo=["discount","deleteProduct"].includes(a)&&editProduct(users,p,id,b,check,active);
      const before=orders.length;
      if (a === "cart") check([1, -1].includes(b.delta));
      if (["shop","product"].includes(a)) check(merchant(u), "Gunakan akun penjual.");
      if (a === "shop")
        check(
          !u.shop &&
            !users.some(
              (x) => x.shop.toLowerCase() === str(b.shop, 45).toLowerCase(),
            ),
          "Nama toko sudah digunakan",
        );
      if (a === "stock" || a === "product") {
        const min = a === "stock" ? 0 : 1;
        check(["number","string"].includes(typeof b.stock) &&
          /^\d{1,3}$/.test(b.stock) && +b.stock >= min,
          "Stok harus berupa bilangan bulat " + min + "–999 unit.");
      }
      if (a === "address") Object.assign(u,receiver({...b,recipient:b.recipient===undefined?(u.recipient||u.name):b.recipient},check,str,false));
      if (a === "shop" && !u.shop) u.shop = str(b.shop, 45);
      if(a==="hours"){
        check(u.category==="food"&&u.shop,"Khusus dapur PasarFood.");
        u.hours=schedule(b,check);if(!u.hours)u.foodOpen=false;
      }
      if (a === "kitchen") {
        check(!u.goodsOnly,"Gunakan akun PasarFood untuk mengelola dapur.");
        check(!b.open||!requiresBank(u)||u.bank,"Lengkapi rekening terlebih dahulu.");
        check(merchant(u) && u.shop && u.pickup, "Atur titik jemput toko terlebih dahulu.");
        check(typeof b.open==="boolean","Pilih status restoran.");
        u.foodOpen=b.open;
      }
      if (a === "fav")
        u.fav = u.fav.includes(p.id)
          ? u.fav.filter((x) => x !== p.id)
          : [...u.fav, p.id];
      if (a === "cart") {
        check(p.owner !== id, "Gunakan akun pembeli untuk produk sendiri");
        const basket = p.food ? (u.foodCart ??= {}) : u.cart;
        if(p.food && b.delta===1){
          check(Object.keys(basket).every(k=>products[k].owner===p.owner),
            "Selesaikan atau kosongkan pesanan restoran sebelumnya di Keranjang Food.");
        }
        let qty = (basket[p.id] || 0) + (b.delta === 1 ? 1 : -1);
        check(qty <= p.stock || b.delta === -1, "Stok tidak cukup");
        if (qty > 0) basket[p.id] = qty;
        else delete basket[p.id];
      }
      if (a === "product") {
        check(u.category!=="food"||b.food,"Akun PasarFood hanya dapat menerbitkan menu.");
        check(!u.goodsOnly||!b.food,"Gunakan akun PasarFood untuk menu.");
        check(!requiresBank(u)||u.bank&&u.pickup,"Simpan rekening dan titik jemput terlebih dahulu.");
        if(b.food){
          check((u.foodOpen||u.category==="food") && u.pickup && +b.cat===2, "Aktifkan Pasar Food dan atur titik jemput.");
          check(["Makanan utama","Camilan","Minuman","Dessert","Paket"].includes(b.food),"Pilih kategori menu.");
          check(/^\d{1,3}$/.test(b.prep) && +b.prep>=1 && +b.prep<=180,"Waktu masak 1–180 menit.");
        }
        const amount = typeof b.price === "string" ? b.price.trim() : b.price;
        const price = typeof amount === "number" ? amount :
          typeof amount === "string" && /^(?:\d{1,10}|[1-9]\d{0,2}(?:\.\d{3}){1,3})$/.test(amount)
            ? Number(amount.replaceAll(".", "")) : NaN;
        check(Number.isInteger(price) && price > 0 && price <= 1e9,
          "Harga harus Rp1–Rp1.000.000.000. Contoh 10000 atau 10.000.");
        const name = str(b.name, 70), desc = str(b.desc, 800);
        db.prepare("insert into images values(?,?)").run(products.length, photo);
        products.push({
          id: products.length,
          owner: id,
          name,
          price,
          stock: +b.stock,
          img: "/photos/" + products.length,
          cat: +b.cat,
          ...(b.food ? {food:b.food,prep:+b.prep} : {}),
          desc,
        });
      }
      if (a === "stock") {
        check(
          p.owner === id &&
            Number.isInteger(+b.stock) &&
            +b.stock >= 0 &&
            +b.stock <= 999,
        );
        if (b.mode === "increase") {
          check(+b.stock > 0 && p.stock + Number(b.stock) <= 999, "Jumlah tambahan minimal 1 dan total maksimal 999 unit.");
          p.stock += Number(b.stock);
        } else p.stock = +b.stock;
      }
      const oldBank=u.bank;
      quote=delivery({s,id,b,db,check,str,now});
      if(quote)return;
      if(a==="dispatch"&&oldBank!==u.bank&&u.review){
        check(u.review!=="pending","Tunggu keputusan verifikasi sebelum mengubah rekening.");
        u.review="required";u.revision=crypto.randomUUID();u.reviewNote="";
      }
      if(["developer","applyPartner","dispatch"].includes(a)){
        const target=a==="developer"?b.target:id;
        if(blocked(users[target])&&merchant(users[target])){
          for(const buyer of users)for(const basket of [buyer.cart,buyer.foodCart]){
            for(const k of Object.keys(basket||{}))if(products[k]?.owner===target)delete basket[k];
          }
        }
      }
      if(a==="social"&&b.op==="message"&&b.file)check(limit("dmfile:"+id,8),"Tunggu sebelum mengirim lampiran.");
      community=social.apply({attachment,s,id,b,media,db,check,str,limit,supportEmail:this.supportEmail});
      if(a)publish({db,s,id,b,before,promo,agent:community.agent,supportEmail:this.supportEmail});
      if (a)
        db.prepare("update market set data=? where id=1").run(
          JSON.stringify(s),
        );
      };
      commit();
      if(lastNotice!==null){
        const events=new Map();
        for(const n of db.prepare("SELECT seq,audience,view,label FROM notices WHERE seq>? ORDER BY seq").all(lastNotice)){
          if(!events.has(n.audience))events.set(n.audience,[]);
          events.get(n.audience).push(n);
        }
        if(events.size)queued=queuePush(db,s.users,events);
      }
      });
      if(queued){
        // Claim jobs synchronously. Alarm remains a watchdog for interruptions and retries.
        const dispatch=flushPush(db,users,this.resetOrigin).catch(()=>console.warn("Pengiriman push tertunda"));
        ctx.waitUntil(dispatch.then(()=>this.schedulePush()));
        await this.schedulePush().catch(()=>console.warn("Penjadwalan push tertunda"));
      }
      if(a==="social"&&b.op==="block"){
        this.chatMemory?.delete(id+":"+b.peer);this.chatMemory?.delete(b.peer+":"+id);
      }
      if(a==="social"&&["message","block"].includes(b.op))wakeChat(ctx,db,b.peer);
      if(a==="developer"&&b.op==="list"&&env.ANALYTICS){
        try{await snapshot(env.ANALYTICS,s);quote.synced=true}catch{quote.synced=false}
      }
      if(a==="travel"&&["finish","cancel"].includes(b.op))this.livePins?.delete(gpsKey(true,b.tripId));
      if(a==="delivered"||a==="cancel")this.livePins?.delete(b.id);
      if(quote)return res.json(quote);
      if (auth || a === "logout") {
        if(token)db.prepare("DELETE FROM push_inbox WHERE session=?").run(sha(token));
        if(token)db.prepare("DELETE FROM devices WHERE session=?").run(sha(token));
        if (token) db.prepare("DELETE FROM sessions WHERE token=?").run(sha(token));
        if (auth) {
          const t = crypto.randomBytes(32).toString("hex");
          db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(sha(t), id, now() + ttl);
          res.cookie(cookie, t, { ...opts, maxAge: ttl });
        } else res.clearCookie(cookie, opts);
      }
      const { hash, googleSub, salt: privateSalt, ...profile } = u;
      if(id!==null){
        const device=token&&!auth&&db.prepare("SELECT sub FROM devices WHERE session=?").get(sha(token));
        profile.pushActive=!!device;
        profile.pushWake=!!device&&JSON.parse(device.sub).wake===true;
      }
      if(id!==null&&token&&!auth)profile.pushStatus=db.prepare("SELECT status,at FROM push_status WHERE session=?").get(sha(token));
      if(id!==null)profile.travel=travelView(db,s,id);
      if(id!==null)profile.sessionCount=db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE id=? AND expires>?").get(id,now()).n;
      if(u.category==="buyer"){
        const available=k=>!blocked(users[products[k]?.owner]);
        for(const key of ["cart","foodCart"])if(profile[key])profile[key]=Object.fromEntries(Object.entries(profile[key]).filter(([k])=>available(k)));
        profile.fav=profile.fav.filter(available);
      }
      if(this.policy.admin(u,id))profile.developer=true;

      if(partner(u))profile.reviewReady=this.policy.ready;
      const serviceTime=now();
      if(u.category==="food")profile.accepting=accepting(u,serviceTime);
      return res.json({
        id,
        u: profile,
        notices:id===null?[]:db.prepare("SELECT seq,label,view,ref,time FROM notices WHERE audience IN (?,?) ORDER BY seq DESC LIMIT 50").all("u"+id,u.category||"buyer").map(n=>({...n,kind:noticeKind(n.view),device:deviceNotice(n)})),
        community,canIncreaseStock: true,
        providers:{...providers,places:!!this.placesKey},
        products: products.map((p) => p.deleted||p.owner!==id&&(p.hidden||blocked(users[p.owner])) ? {id:p.id,deleted:true,stock:0} : ({ ...p, ...(p.owner===id&&active?.has(p.id)?{blockingOrder:active.get(p.id)}:{}), shop: users[p.owner].shop, pickupReady: !!users[p.owner].pickup, ...(p.food ? {open:accepting(users[p.owner],serviceTime),hours:users[p.owner].foodOpen?users[p.owner].hours:null} : {}) })),
        orders: visibleOrders(orders,id,users),
      });
    } catch (e) {
      if (!e.safe) console.error(e);
      return res
        .status(e.safe ? e.status || 400 : 500)
        .json({ error: e.safe ? e.message : "Gagal memproses permintaan" });
    }
  }
}

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/chat-live" || pathname === "/api" || pathname.startsWith("/photos/") || pathname.startsWith("/moments/"))
      return env.MARKET.get(env.MARKET.idFromName("utama"), { locationHint: "apac" }).fetch(request);
    return env.ASSETS.fetch(request);
  },
};
