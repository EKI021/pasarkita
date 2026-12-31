import {blocked} from "./review.mjs";
import {merchant} from "./kitchen.mjs";
import {point,fare} from "./delivery.mjs";

export function nearby(users,position,check){
  const location=point(position,check);
  return users.flatMap((shop,id)=>{
    if(blocked(shop)||!shop.shop||!shop.pickup||!shop.verifiedAt)return [];
    const {meters}=fare(location,shop.pickup);
    return meters<=20000?[{id,meters}]:[];
  }).sort((a,b)=>a.meters-b.meters);
}

export function pendingProducts(orders,owner){
  const active=new Map();
  for(const order of orders){
    if(order.owner!==owner||order.cancel||order.times.length>=6)continue;
    for(const item of order.items)active.set(item.id,order.id);
  }
  return active;
}

export function editProduct(users,p,id,b,check,active){
  check(merchant(users[id])&&p.owner===id,"Hanya pemilik toko yang dapat mengubah produk.");
  if(b.action==="deleteProduct"){
    check(!active.has(p.id),"Produk masih dipesan di #PK"+active.get(p.id)+". Tunggu semua pesanan diterima pembeli atau dibatalkan.");
    p.deleted=true;
    p.stock=0;
    for(const user of users){
      delete user.cart?.[p.id];
      delete user.foodCart?.[p.id];
      user.fav=user.fav?.filter(x=>x!==p.id) || [];
    }
    return;
  }
  check(Number.isInteger(b.off)&&b.off>=0&&b.off<=99,"Diskon harus bilangan bulat 0–99%.");
  if((p.off||0)===b.off)return;
  p.basePrice??=p.price;
  p.off=b.off;
  p.price=Math.max(1,Math.round(p.basePrice*(100-p.off)/100));
  return p.off>0;
}

export function publish({recipients,db,s,id,b,before,promo,agent,supportEmail}){
  const a=b.action;
  const send=(to,label,view,ref)=>{
    if(to==null||to===id)return;
    if(Number.isInteger(to))recipients?.add(to);
    const audience=typeof to==="number"?"u"+to:to;
    db.prepare("INSERT INTO notices(audience,label,view,ref,time) VALUES(?,?,?,?,?)").run(audience,label,view,ref,Date.now());
    db.prepare("DELETE FROM notices WHERE audience=? AND seq IN (SELECT seq FROM notices WHERE audience=? ORDER BY seq DESC LIMIT -1 OFFSET 50)").run(audience,audience);
  };
  if(promo){
    const p=s.products[b.id];
    send("buyer",s.users[id].shop+" · Diskon "+p.off+"% untuk "+p.name,"detail",p.id);
  }
  if(a==="social"){
    if(b.op==="message")send(b.peer,"Pesan baru dari "+s.users[id].name,"dm",id);
    if(b.op==="support"){
      const target=agent?b.peer:s.users.findIndex(x=>supportEmail&&x.email===supportEmail&&x.verifiedAt);
      if(target>=0)send(target,"Pesan baru di Bantuan PasarKita","support",agent?b.peer:id);
    }
  }
  if(a==="checkout"){
    for(const o of s.orders.slice(0,s.orders.length-before)){
      send(o.owner,"Pesanan baru #PK"+o.id+" · "+o.method,"track",o.id);
      send("u"+id,"Pesanan dibuat #PK"+o.id,"track",o.id);
    }
    return;
  }
  const labels={pay:"Referensi transfer masuk · Periksa mutasi",approve:"Pembayaran diterima",reject:"Pembayaran ditolak",
    cancel:"Pesanan dibatalkan",claim:"Kurir menerima tugas",delivered:"Kurir menyerahkan pesanan",
    arrive:b.n===3?"Kurir tiba di toko":"Kurir tiba di tujuan",chat:"Pesan pesanan baru",
    step:["","Pesanan sedang disiapkan","Siap dijemput · Mencari kurir","Diambil kurir","Sedang diantar","Pesanan diterima"][b.n]};
  if(!Object.hasOwn(labels,a))return;
  const o=s.orders.find(x=>x.id===b.id);
  if(a==="step"&&b.n===2)send("courier",s.users[id].shop+" mencari kurir · #PK"+o.id,"orders",o.id);
  for(const participant of new Set([o.owner,o.buyer,o.courier]))
    send(participant,labels[a]+" · #PK"+o.id,a==="chat"?"orderChat":"track",o.id);
}
