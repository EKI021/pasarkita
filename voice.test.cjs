const test=require("node:test"),assert=require("node:assert/strict");
const vm=require("node:vm"),fs=require("node:fs");
function setup(){
  const spoken=[],timers=[],banners=[];
  const ctx=vm.createContext({
    view:"home",mobilePush:{banner:text=>banners.push(text)},banners,
    window:{SpeechSynthesisUtterance:class{constructor(text){this.text=text}},
      speechSynthesis:{getVoices:()=>[],speak:l=>spoken.push(l),cancel(){}}},
    document:{addEventListener(){},getElementById(){},hidden:false},alertAudio:null,
    setTimeout(f){timers.push(f);return timers.length},clearTimeout(i){timers[i-1]=null}
  });
  for(const file of ["voice","commerce"])vm.runInContext(fs.readFileSync("public/"+file+".js","utf8"),ctx);
  return {ctx,spoken,next(){spoken.at(-1).onend();timers.at(-1)()}};
}
test("Promo dibaca dua kali, perubahan status berurutan dan tanpa duplikat",()=>{
  const {ctx,spoken,next}=setup();
  const d={id:1,u:{},products:[{shop:"Almas Store",name:"Ikan",off:20}],orders:[{id:1001}],notices:[]};
  ctx.receiveNotices(d);
  d.notices=[{seq:2,view:"track",ref:1001,label:"Sedang diantar · #PK1001"},
    {seq:1,view:"detail",ref:0,label:"Almas Store · Diskon 20% untuk Ikan"}];
  ctx.receiveNotices(d);ctx.receiveNotices(d);
  assert.equal(spoken.length,1);
  assert.deepEqual(ctx.banners,["Almas Store · Diskon 20% untuk Ikan","Sedang diantar · #PK1001"]);
  assert.equal(spoken[0].lang,"id-ID");
  assert.match(spoken[0].text,/Toko Almas Store lagi ada diskon 20 persen/);
  next();assert.equal(spoken[1].text,spoken[0].text);
  next();assert.match(spoken[2].text,/sedang diantar/);
  next();assert.equal(spoken.length,3);
  d.u.sound=false;d.notices[0].seq=3;ctx.receiveNotices(d);
  assert.equal(spoken.length,3);
});
test("Pesanan penjual memakai nama, jumlah, produk dan metode pembayaran",()=>{
  const {ctx}=setup();
  const order={id:1001,buyer:1,items:[{name:"Jeruk",qty:3}],times:[1],method:"COD"};
  const read=()=>ctx.announcement({label:"Pesanan baru #PK1001 · "+order.method,ref:1001,view:"track"},
    {orders:[order],community:{people:[null,{name:"Rina"}]}}).text;
  assert.match(read(),/Rina ingin memesan 3 Jeruk.*Segera proses/);
  order.method="QRIS";assert.match(read(),/Periksa pembayaran/);
});
test("Banner tetap tampil saat push aktif, suara mati, dan panel notifikasi terbuka",()=>{
  const {ctx,spoken}=setup();
  ctx.view="alerts";ctx.window.Notification={permission:"granted"};
  const d={id:0,u:{pushActive:true,sound:false,muted:["promo"]},notices:[]};
  ctx.receiveNotices(d);
  d.notices=[{seq:3,kind:"promo",label:"Promo"},{seq:2,kind:"chat",label:"Pesan"},{seq:1,kind:"orders",label:"Diantar"}];
  ctx.receiveNotices(d);ctx.receiveNotices(d);
  assert.deepEqual(ctx.banners,["Diantar","Pesan"]);
  assert.equal(spoken.length,0);
});

test("Permintaan jemput masuk ke suara dan push TravelKita",async()=>{
  const {deviceNotice}=await import("./src/push.mjs");
  const {ctx}=setup();
  const event={view:"travel",label:"Permintaan jemput baru di TravelKita",seq:22};
  assert.match(ctx.announcement(event,{}).text,/Permintaan jemput/);
  assert.deepEqual(deviceNotice(event),{title:"TravelKita",body:event.label,seq:22});
});
