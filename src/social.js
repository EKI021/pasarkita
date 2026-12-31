const crypto = require("node:crypto");
const { imageType } = require("./image");

function clip(data) {
  function boxes(buf, name) {
    const found = [];
    for(let i=0; i<buf.length;) {
      const n=buf.readUInt32BE(i);
      if(n<8 || i+n>buf.length) throw Error();
      if(buf.toString("ascii",i+4,i+8)===name) found.push(buf.subarray(i+8,i+n));
      i+=n;
    }
    return found;
  }
  const [movie]=boxes(data,"moov");
  if(!boxes(data,"ftyp").length || !boxes(data,"mdat").length || boxes(movie,"mvex").length) throw Error();
  function duration(buf){
    const offset=buf[0]===1?20:12;
    const seconds=(offset===20?Number(buf.readBigUInt64BE(24)):buf.readUInt32BE(16))/buf.readUInt32BE(offset);
    if(!(seconds>0 && seconds<=30)) throw Error();
  }
  duration(boxes(movie,"mvhd")[0]);
  let video=false;
  for(const track of boxes(movie,"trak")){
    const [media]=boxes(track,"mdia");
    duration(boxes(media,"mdhd")[0]);
    if(boxes(media,"hdlr")[0].toString("ascii",8,12)==="vide") video=true;
  }
  if(!video) throw Error();
}
exports.upload=async (src,check)=>{
  check(typeof src==="string" && /^data:(video\/mp4|image\/(jpeg|webp|png));base64,/.test(src),"Pilih foto atau video MP4.");
  const video=src.startsWith("data:video");
  let data=Buffer.from(src.split(",")[1],"base64");
  check(data.length <= (video?10000000:5000000),"Ukuran media terlalu besar.");
  try {
    if(video) clip(data);
    else if(!imageType(data)) throw Error();
  } catch {check(false,"Gunakan foto valid atau MP4 biasa maksimal 30 detik.");}
  return {data,video};
};
exports.apply=({attachment,s,id,b,media,db,check,str,limit,supportEmail})=>{
  const {users,products,orders}=s;
  const net=s.social??={posts:[],threads:{},friends:[],messages:[]};
  const {posts,threads,friends,messages}=net;
  const support=net.support??=[];
  const agent=!!supportEmail&&!!users[id]?.verifiedAt&&users[id].email===supportEmail;
  const {op,target,peer}=b;
  const valid=i=>Number.isSafeInteger(i)&&!!users[i]?.verifiedAt;
  const pair=f=>f.from===id&&f.to===peer||f.to===id&&f.from===peer;
  const link=friends.find(pair);
  const blocks=net.blocks??=[];
  const key=id+":"+peer;
  const denied=blocks.includes(key)||blocks.includes(peer+":"+id);
  const time=Date.now();
  if(b.action==="social"){
    check(valid(id)&&limit("social:"+id,60),"Masuk kembali atau tunggu sebentar.");
    if(op==="block"||op==="unblock"){
      check(valid(peer)&&peer!==id);
      net.blocks=blocks.filter(k=>k!==key);
      if(op==="block")net.blocks.push(key);
    }else if(op==="support"){
      const customer=agent?peer:id;
      check(valid(customer)&&(!agent||support.some(m=>m.customer===customer)),"Percakapan CS tidak tersedia.");
      support.push({customer,agent,text:str(b.text,500),time});
    }else if(op==="publish"){
      check(media&&typeof b.caption==="string"&&b.caption.length<=500);
      const key=crypto.randomUUID();
      db.prepare("INSERT INTO moments VALUES(?,?,?)").run(key,+media.video,media.data.length);
      for(let i=0;i*1048576<media.data.length;i++)
        db.prepare("INSERT INTO moment_chunks VALUES(?,?,?)").run(key,i,media.data.subarray(i*1048576,(i+1)*1048576));
      posts.push({key,video:media.video,author:id,caption:b.caption.trim(),time});
    }else if(["invite","accept","remove","message"].includes(op)){
      check(valid(peer)&&peer!==id);
      if(op!=="remove")check(!denied,"Percakapan diblokir.");
      if(op==="invite"){
        check(users[peer].invites!==false,"Pengguna membatasi permintaan teman.");
        check(!link); friends.push({from:id,to:peer,accepted:false});
      }else if(op==="accept"){
        check(link?.to===id&&!link.accepted);link.accepted=true;
      }else if(op==="remove"){
        check(link);friends.splice(friends.indexOf(link),1);
      }else{
        check(users[peer].shop || messages.some(pair) || link?.accepted || orders.some(o=>!o.cancel&&[id,peer].every(i=>[o.owner,o.buyer,o.courier].includes(i))),"Tambahkan sebagai teman sebelum mengirim pesan.");
        messages.push({from:id,to:peer,mid:crypto.randomUUID(),...(b.file?attachment(db,id,peer,b.file,check):{text:str(b.text,500)}),time});
      }
    }else{
      check(typeof target==="string" && /^(product|post):\d+$/.test(target));
      const n=Number(target.split(":")[1]), product=target.startsWith("product:");
      check(product?products[n]&&!products[n].hidden&&!products[n].deleted:posts[n]&&!posts[n].hidden&&!posts[n].deleted);
      const thread=threads[target]??={likes:[],comments:[],ratings:[]};
      const {likes,comments,ratings}=thread;
      if(op==="like"){
        if(likes.includes(id)) likes.splice(likes.indexOf(id),1);else likes.push(id);
      }else if(op==="comment"){
        check(b.parent==null||Number.isSafeInteger(b.parent)&&comments[b.parent]);
        comments.push({author:id,text:str(b.text,500),parent:b.parent??null,time});
      }else if(op==="rate"){
        check(product&&orders.some(o=>o.buyer===id&&!o.cancel&&o.times.length===6&&o.items.some(i=>i.id===n)),"Ulasan tersedia setelah pesanan diterima.");
        check(Number.isInteger(b.stars)&&b.stars>=1&&b.stars<=5);
        const review={author:id,stars:b.stars,text:str(b.text,300),time};
        const old=ratings.find(r=>r.author===id);
        if(old) Object.assign(old,review);else ratings.push(review);
      }else if(op==="delete"){
        check(!product&&posts[n].author===id);
        db.prepare("DELETE FROM moments WHERE key=?").run(posts[n].key);
        db.prepare("DELETE FROM moment_chunks WHERE key=?").run(posts[n].key);
        posts[n]={deleted:true};delete threads[target];
      }else check(false);
    }
  }
  const mine=x=>x.from===id||x.to===id;
  return {
    people:users.map((u,i)=>valid(i)&&(id!==null||u.shop||posts.some(p=>p.author===i))?{name:u.name,shop:u.shop,category:u.category,avatar:u.avatar,invites:u.invites!==false}:null),
    posts:posts.map(p=>p.hidden?{deleted:true}:p),threads:Object.fromEntries(Object.entries(threads).filter(([key])=>{const [type,i]=key.split(":");return !(type==="post"?posts:products)[i]?.hidden}).map(([key,t])=>[key,{...t,likes:t.likes.length,liked:t.likes.includes(id)}])),
    agent,support:support.filter(m=>agent||m.customer===id),
    blocked:net.blocks.filter(k=>k.startsWith(id+":")).map(k=>Number(k.split(":")[1])),
    friends:friends.filter(mine),messages:messages.filter(mine)
  };
};
