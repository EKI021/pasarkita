import {restricted} from "./ops.mjs";
import crypto from "node:crypto";
import {imageType} from "./image.js";

export const partner=u=>["seller","food","courier","travelDriver"].includes(u?.category);
export const blocked=u=>restricted(u)||partner(u)&&!!u.review&&u.review!=="approved";
export function setupReview(db,env){
  db.exec("CREATE TABLE IF NOT EXISTS partner_files(uid INTEGER PRIMARY KEY, body BLOB NOT NULL, expires INTEGER NOT NULL)");
  db.exec("CREATE TABLE IF NOT EXISTS review_log(seq INTEGER PRIMARY KEY, actor INTEGER, subject INTEGER, event TEXT, at INTEGER)");
  const {DEVELOPER_ACCOUNT:account,DEVELOPER_KEY:secret,KTP_KEY:key}=env;
  const ready=!!account&&secret?.length>=32&&/^[a-f0-9]{64}$/i.test(key)&&secret!==key;
  return {
    ready:!!ready,
    admin:(u,id)=>!!ready&&u?.category==="buyer"&&!!u.verifiedAt&&account===id+":"+u.email,
    valid:value=>typeof value==="string"&&value.length===secret.length&&
      crypto.timingSafeEqual(crypto.createHash("sha256").update(value).digest(),crypto.createHash("sha256").update(secret).digest()),
    key:ready?Buffer.from(key,"hex"):null
  };
}
function seal(data,key,aad){
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv("aes-256-gcm",key,iv);
  cipher.setAAD(Buffer.from(aad));
  const body=Buffer.concat([cipher.update(Buffer.from(JSON.stringify(data),"utf8")),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),body]);
}
function open(data,key,aad){
  const raw=Buffer.from(data),cipher=crypto.createDecipheriv("aes-256-gcm",key,raw.subarray(0,12));
  cipher.setAAD(Buffer.from(aad));
  cipher.setAuthTag(raw.subarray(12,28));
  return JSON.parse(Buffer.concat([cipher.update(raw.subarray(28)),cipher.final()]).toString());
}
export function review({db,s,id,b,policy,check,str}){
  const {users,products,orders}=s,u=users[id],now=Date.now();
  const log=(target,event)=>db.prepare("INSERT INTO review_log(actor,subject,event,at) VALUES(?,?,?,?)").run(id,target,event,now);
  const remove=uid=>db.prepare("DELETE FROM partner_files WHERE uid=?").run(uid);
  check(policy.ready,"Verifikasi sedang disiapkan pengelola.");
  if(b.action==="applyPartner"){
    check(partner(u)&&(!["approved","pending"].includes(u.review)||["courier","travelDriver"].includes(u.category)&&u.review==="approved"&&!u.bankVerified)&&b.consent===true);
    const name=str(b.legalName,100),address=str(b.legalAddress,250),nik=str(b.nik,16);
    check(/^\d{16}$/.test(nik)&&name.length>=2&&address.length>=5,"Periksa data sesuai KTP.");
    if(["courier","travelDriver"].includes(u.category)){
      const channel=str(b.channel,30),number=str(b.account,24),holder=str(b.holder,70);
      check(/^ID_[A-Z0-9_]+$/.test(channel)&&/^\d{5,24}$/.test(number)&&holder.toLowerCase()===name.toLowerCase()&&!holder.includes("|"),"Cocokkan nama pemilik dengan KTP dan periksa nomor rekening.");
      u.bank=[channel,number,holder].join(" | ");u.bankVerified=false;
    }
    check(["courier","travelDriver"].includes(u.category)||u.bank&&u.shop,"Lengkapi toko dan rekening di pengaturan pembayaran.");
    check(typeof b.photo==="string"&&b.photo.length<=1100000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(b.photo),"Gunakan foto JPEG maksimal 800 KB.");
    const bytes=Buffer.from(b.photo.split(",")[1],"base64");
    check(bytes.length<=819200&&imageType(bytes)==="image/jpeg"&&bytes.at(-2)===255&&bytes.at(-1)===217,"Foto JPEG tidak valid.");
    u.revision=crypto.randomUUID();
    db.prepare("INSERT OR REPLACE INTO partner_files VALUES(?,?,?)").run(id,seal({name,nik,address,photo:b.photo,bank:u.bank||""},policy.key,id+":"+u.revision),now+7*86400000);
    u.review="pending";u.reviewNote="";log(id,"Diajukan");
    return;
  }
  check(policy.admin(u,id)&&policy.valid(b.secret),"Akses developer ditolak.");
  if(b.op==="list"){
    const groups=["buyer","seller","courier","food","travelDriver"];
    const rows=users.map((x,i)=>({id:i,access:x.banned?"Blokir":restricted(x)?"Ditangguhkan":"Aktif",name:x.name,shop:x.shop,category:x.category,status:partner(x)?x.review||"legacy":"buyer",revision:x.revision||""}));
    const page=Number.isSafeInteger(b.page)&&b.page>0?b.page:0;
    const matches=rows.filter(x=>(!b.filter||x.category===b.filter||x.status===b.filter)&&
      (x.name+" "+x.shop+" #"+x.id).toLowerCase().includes(String(b.q||"").toLowerCase()));
    log(id,"Dashboard");
    return {counts:groups.map(g=>rows.filter(x=>x.category===g).length),orders:orders.length,products:products.filter(x=>!x.deleted).length,
      total:matches.length,rows:matches.slice(page*25,page*25+25),
      logs:db.prepare("SELECT * FROM review_log ORDER BY seq DESC LIMIT 30").all()};
  }
  const i=b.target,x=users[i];
  check(Number.isSafeInteger(i)&&partner(x)&&i!==id&&(x.revision||"")===b.revision,"Muat ulang data mitra.");
  if(b.op==="request"){
    check(!x.review||x.review==="approved");
    x.review="required";x.revision=crypto.randomUUID();log(i,"Verifikasi diminta");
  }else{
    const row=db.prepare("SELECT * FROM partner_files WHERE uid=?").get(i);
    check(x.review==="pending"&&row&&row.expires>now,"Pengajuan tidak aktif.");
    const data=open(row.body,policy.key,i+":"+x.revision);
    if(b.op==="inspect"){
      log(i,"Dokumen dibuka");
      return {data};
    }
    check(["approve","reject"].includes(b.op)&&db.prepare("SELECT 1 FROM review_log WHERE actor=? AND subject=? AND event='Dokumen dibuka' AND seq>(SELECT MAX(seq) FROM review_log WHERE subject=? AND event='Diajukan')").get(id,i,i),"Buka dokumen terlebih dahulu.");
    if(b.op==="approve"){
      check(b.identity===true&&data.bank===(x.bank||"")&&data.bank&&b.bank===true,"Konfirmasi pemeriksaan identitas dan rekening.");
      x.bankVerified=true;x.review="approved";x.reviewNote="";
    }else{
      x.review="rejected";x.reviewNote=str(b.note,180);
    }
    remove(i);log(i,b.op==="approve"?"Disetujui":"Ditolak");
  }
  db.prepare("INSERT INTO notices(audience,label,view,ref,time) VALUES(?,?,?,?,?)").run("u"+i,"Verifikasi mitra "+({approved:"disetujui",rejected:"ditolak",required:"diperlukan"})[x.review],"account",i,now);
}
