import {blocked} from "./review.mjs";
import {merchant,requiresBank,accepting} from "./kitchen.mjs";
import {imageType} from "./image.js";
import crypto from "node:crypto";

export function point(value,check){
  const parts=typeof value==="string"?value.trim().split(","):[];
  check(parts.length===2&&parts.every(v=>/^-?\d{1,3}(\.\d+)?$/.test(v.trim()))&&
    Math.abs(+parts[0])<=90&&Math.abs(+parts[1])<=180,"Isi koordinat lintang, bujur dari GPS atau Google Maps.");
  return parts.map(v=>Number(v).toFixed(6)).join(",");
}
export function fare(start,end){
  const [a,b]=start.split(",").map(Number),[c,d]=end.split(",").map(Number);
  const rad=Math.PI/180;
  const h=Math.sin((a-c)*rad/2)**2+Math.cos(a*rad)*Math.cos(c*rad)*Math.sin((b-d)*rad/2)**2;
  const meters=Math.ceil(12742000*Math.asin(Math.min(1,Math.sqrt(h))));
  return {meters,fee:Math.max(1,Math.ceil(meters/2000))*2000};
}
export function receiver(b,check,str,required=true){
  check(typeof b.recipient==="string"&&b.recipient.trim()&&b.recipient.length<=80,"Isi nama penerima, maksimal 80 karakter.");
  check(typeof b.address==="string"&&b.address.trim()&&b.address.length<=240,"Isi alamat lengkap penerima, maksimal 240 karakter.");
  const destination=required||b.destination?point(b.destination,check):"";
  return {recipient:str(b.recipient,80),address:str(b.address,240),destination};
}
import {hosted,prepareInvoice} from "./finance.mjs";
export function delivery({s,id,b,db,check,str,now,testPay=false}){
  const {users,products,orders}=s,u=users[id],a=b.action;
  if(a==="pickup"||a==="dispatch"){
    check(merchant(u)&&u.shop,"Buka toko terlebih dahulu.");
    const recent=u.pickupHistory||[];
    if(u.pickup)recent.unshift({pin:u.pickup,address:u.pickupAddress||""});
    u.pickup=point(b.pickup,check);
    if(b.pickupAddress!==undefined){
      check(typeof b.pickupAddress==="string"&&b.pickupAddress.length<=240,"Alamat toko maksimal 240 karakter.");
      u.pickupAddress=b.pickupAddress.trim();
    }
    u.pickupHistory=[{pin:u.pickup,address:u.pickupAddress||""},...recent]
      .filter((entry,i,list)=>list.findIndex(x=>x.pin===entry.pin)===i).slice(0,5);
    if(a==="pickup")return;
    if(requiresBank(u)){
      const bank=str(b.bankName,45),number=str(b.bankNumber,24),holder=str(b.bankHolder,70);
      check(/^\d{5,24}$/.test(number)&&![bank,holder].some(x=>/[<>|]/.test(x)),"Periksa nama bank, nomor rekening, dan nama pemilik.");
      u.bank=[bank,number,holder].join(" | ");
    }else u.bank=b.bank?.trim()?str(b.bank,150):"";
    if(b.removeQR) delete u.qris;
    if(b.img){
      check(typeof b.img==="string"&&b.img.length<2500000,"Ukuran QRIS terlalu besar.");
      const data=Buffer.from(b.img.split(",")[1]||"","base64");
      check(imageType(data)&&data.length<1000000,"Unggah foto QRIS valid di bawah 1 MB.");
      const key=crypto.randomUUID();
      db.prepare("INSERT INTO moments VALUES(?,?,?)").run(key,0,data.length);
      db.prepare("INSERT INTO moment_chunks VALUES(?,?,?)").run(key,0,data);
      u.qris=key;
    }
  }
  if(a==="checkout"||a==="quote"){
    if(a==="checkout")check(b.signature,"Tampilan checkout sudah lama. Muat ulang halaman untuk menghitung ongkir.");
    const food=b.basket==="food";
    const basket=food?(u.foodCart||{}):u.cart;
    check(b.cart===JSON.stringify(basket),"Keranjang berubah. Muat ulang halaman.");
    const {destination,address,recipient}=receiver(b,check,str);
    const groups=new Map();
    for(const [key,qty] of Object.entries(basket)){
      const {img,...p}=products[key],seller=users[p.owner];
      check(Boolean(p.food)===food,"Periksa jenis keranjang.");
      check(!blocked(seller),"Mitra belum disetujui.");check(!p.hidden&&!p.deleted,"Produk tidak tersedia.");if(food)check(accepting(seller,now()),"Restoran sedang tutup. Silakan coba lagi nanti.");
      check(seller.pickup,seller.shop+" belum menyimpan titik jemput. Minta penjual membuka Toko Saya → Titik jemput toko, lalu hitung ulang ongkir.");
      check(p.stock>=qty,"Stok berubah. Periksa keranjang.");
      check(["COD","QRIS","Transfer"].includes(b.method)||testPay&&hosted(b.method),"Pilih metode pembayaran.");
      const target=hosted(b.method)?"Xendit":b.method==="QRIS"?seller.qris:b.method==="Transfer"?seller.bank:"COD";
      check(target,"Metode belum tersedia di "+seller.shop+". Pilih COD atau hubungi toko.");
      if(!groups.has(p.owner))groups.set(p.owner,{owner:p.owner,shop:seller.shop,pickup:seller.pickup,pickupAddress:seller.pickupAddress||"",
        destination,address,recipient,method:b.method,target,...fare(seller.pickup,destination),total:0,items:[]});
      const row=groups.get(p.owner);
      row.items.push({...p,qty});
      row.total+=p.price*qty;
    }
    check(groups.size,"Keranjang kosong.");
    const rows=[...groups.values()];
    if(food){
      check(rows.length===1,"Pilih satu restoran per pesanan.");
      rows[0].food=true;
      rows[0].prep=Math.max(...rows[0].items.map(i=>i.prep));
      rows[0].kitchenNote=b.kitchenNote?str(b.kitchenNote,240):"";
    }
    for(const row of rows)row.total+=row.fee;
    const signature=crypto.createHash("sha256").update(JSON.stringify(rows)).digest("hex");
    if(a==="quote")return {signature,rows:rows.map(({shop,meters,fee,total})=>({shop,meters,fee,total}))};
    check(signature===b.signature,"Rincian berubah. Hitung ulang ongkir.");
    for(const row of rows){
      for(const item of row.items)products[item.id].stock-=item.qty;
      orders.unshift({...row,id:1001+orders.length,buyer:id,payment:b.method==="COD"?"cod":"waiting",times:[now()],messages:[]});
      if(hosted(b.method))prepareInvoice(orders[0],now());
    }
    Object.assign(u,{recipient,address,destination});
    if(food)u.foodCart={};
    else u.cart={};
  }
  if(a==="availability"||a==="driverSettings"){
    check(u.category==="courier","Khusus kurir.");
    if(a==="availability"){
      check(typeof b.online==="boolean");
      u.online=b.online;
      if(b.online)u.declined=[];
    }else{
      for(const key of ["phone","plate","vehicle","region"]){
        check(typeof b[key]==="string"&&b[key].length<=80);
        u[key]=b[key].trim();
      }
      check(Number.isInteger(+b.radius)&&+b.radius>=0&&+b.radius<=200);
      if(b.img){
        check(typeof b.img==="string"&&b.img.length<400000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(b.img),"Pilih foto profil yang lebih kecil.");
        const avatar=Buffer.from(b.img.split(",")[1],"base64");
        check(imageType(avatar)==="image/jpeg","Foto tidak valid.");
        db.prepare("INSERT OR REPLACE INTO images VALUES(?,?)").run(-id-1,avatar);
        u.avatar="/photos/"+(-id-1)+"?v="+now();
      }
      u.radius=+b.radius;
      u.sound=!!b.sound;
    }
    return;
  }
  if(!["arrive","decline","delivered","settle","pay","approve","reject","claim","step","chat","cancel","review"].includes(a))return;
  const o=orders.find(v=>v.id===b.id);
  check(o&&!o.cancel,"Pesanan tidak tersedia.");
  const n=o.times.length,buyer=id===o.buyer,seller=id===o.owner,courier=id===o.courier;
  if(a==="decline"||a==="claim"){
    check(u.online&&!u.declined?.includes(o.id),"Aktifkan status online untuk menerima tugas.");
    check(u.category==="courier"&&!buyer&&!seller&&[3,4].includes(n)&&o.courier==null,"Tugas sudah diambil atau tidak tersedia.");
    if(a==="decline"){
      u.declined=[...(u.declined||[]),o.id].slice(-200);
      return;
    }
    o.courier=id;
    o.claimedAt=now();
    return;
  }
  check(buyer||seller||courier,"Anda bukan peserta pesanan.");
  if(a==="settle"){
    check(n===6&&o.fee&&!o.funded&&!o.settledAt&&(o.method==="COD"?seller:courier),"Penerimaan dana belum bisa dicatat.");
    o.settledAt=now();
  }
  if(a==="pay"){
    check(buyer&&o.payment==="waiting"&&n===1,"Periksa status pembayaran.");
    o.reference=str(b.reference,100);
    o.payment="checking";
  }
  if(a==="approve"||a==="reject"){
    check(seller&&n===1&&o.payment==="checking","Pembayaran belum diajukan.");
    o.payment=a==="approve"?"paid":"waiting";
    if(a==="approve")o.paidAt=now();
  }
  if(a==="cancel"){
    check(n===1&&buyer&&(!o.payment||["waiting","cod"].includes(o.payment)),"Pesanan sudah diproses.");
    o.cancel=true;
    o.items.forEach(i=>{if(!products[i.id].deleted)products[i.id].stock+=i.qty});
  }
  if(a==="arrive"){
    check(courier&&n===b.n&&[3,5].includes(n)&&!o.handoff);
    const field=n===3?"atShop":"atDoor";
    check(!o[field],"Kedatangan sudah dicatat.");
    o[field]=now();
  }
  if(a==="delivered"){
    check(courier&&n===5&&!o.handoff,"Hanya kurir yang sedang mengantar dapat menyelesaikan pengiriman.");
    const recipient=str(b.receivedBy,80);
    if(b.img!==undefined){
      check(typeof b.img==="string"&&b.img.length<=2500000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(b.img),"Pilih foto JPG, PNG atau WebP.");
      const raw=Buffer.from(b.img.split(",")[1],"base64");
      check(raw.length<=1800000&&imageType(raw),"Foto tidak valid atau melebihi 1,8 MB.");
      db.prepare("INSERT INTO delivery_photos VALUES(?,?)").run(o.id,raw);
    }
    o.handoff={recipient,time:now(),photo:!!b.img};
  }
  if(a==="step"){
    if(n===5)check(o.handoff,"Tunggu kurir menyelesaikan pengantaran.");
    check(n===b.n&&(n<=2?seller:n<=4?courier:n===5&&buyer),"Tahap pesanan berubah atau akses ditolak.");
    check(o.method==="COD"||o.payment==="paid","Verifikasi pembayaran dahulu.");
    if(n===1&&o.food){
      check(Number.isInteger(b.prep)&&b.prep>0&&b.prep<=180,"Isi waktu masak 1–180 menit.");
      o.prep=b.prep;
    }
    if(n===5&&o.method==="COD"){o.payment="paid";o.paidAt=now()}
    o.times.push(now());
  }
  if(a==="chat")o.messages.push({name:u.name,from:id,text:str(b.text,500),time:now()});
  if(a==="review"){
    check(n===6&&buyer,"Ulasan tersedia setelah pesanan diterima.");
    const target=b.target;
    check(target==="store"||(target==="courier"&&o.courier!=null),"Pilih toko atau kurir.");
    check(Number.isInteger(b.stars)&&b.stars>=1&&b.stars<=5,"Pilih 1–5 bintang.");
    o.feedback??={};
    check(!o.feedback[target],"Ulasan sudah dikirim.");
    o.feedback[target]={stars:b.stars,text:str(b.review,300),time:now()};
  }
}
export function visibleOrders(orders,id,users){
  if(id==null)return [];
  return orders.flatMap(o=>{
    if(o.invoice&&[o.owner,o.buyer,o.courier].includes(id)){
      const {invoice,refundRef,...safe}=o;
      if(o.courier===id){delete safe.target;delete safe.reference;delete safe.kitchenNote}
      return [{...safe,invoice:{expires:invoice.expires,issue:invoice.issue,url:id===o.buyer?invoice.url:undefined}}];
    }
    if(o.buyer===id||o.owner===id)return [o];
    if(o.courier===id){
      const {target,reference,kitchenNote,...visible}=o;
      return [visible];
    }
    if(!blocked(users[id])&&users[id].category==="courier"&&users[id].online&&!users[id].declined?.includes(o.id)&&[3,4].includes(o.times.length)&&!o.cancel&&o.courier==null)
      return [{id:o.id,offer:true,area:o.pickup?.split(",").map(v=>Number(v).toFixed(2)).join(","),food:!!o.food,method:o.method,shop:users[o.owner].shop,meters:o.meters,fee:o.fee}];
    return [];
  });
}
