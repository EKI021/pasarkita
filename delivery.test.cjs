const test = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { registerHooks } = require("node:module");

test("Checkout, pembayaran dan pengiriman lintas akun", async t => {
  const hooks = registerHooks({
    resolve(name, ctx, next) {
      if (["cloudflare:workers","cloudflare:sockets"].includes(name))
        return { shortCircuit:true, url:"data:text/javascript,export class DurableObject{constructor(ctx){this.ctx=ctx}} export function connect(){}" };
      return next(name,ctx);
    }
  });
  t.after(()=>hooks.deregister());
  const {Market} = await import("./src/index.mjs");
  const sql = new DatabaseSync(":memory:");
  t.after(()=>sql.close());
  const market = new Market({ storage:{
    sql:{exec(q,...args){
      if(!args.length && !/^select/i.test(q)) return sql.exec(q);
      return {toArray:()=>sql.prepare(q).all(...args)};
    }},
    transactionSync(fn){sql.exec("BEGIN"); try {fn();sql.exec("COMMIT")} catch(e){sql.exec("ROLLBACK"); throw e}}
  }},{});
  const {fare}=await import("./src/delivery.mjs");
  assert.equal(fare("0,0","0,0").fee,2000);
  assert.equal(fare("0,0","0,0.017").fee,2000);
  assert.equal(fare("0,0","0,0.018").fee,4000);
  const state={users:["seller","buyer","courier","courier"].map((category,i)=>({
    category,shop:i?"":"Laut",name:"User "+i,verifiedAt:1,cart:{},fav:[],address:i?"":"Alamat pribadi"
  })),products:[{owner:0,id:0,name:"Ikan",price:10000,stock:50,img:"/photos/0",cat:11}],orders:[]};
  state.users[1].email="buyer@example.test";
  state.users[3].email="opasarkita@gmail.com";
  sql.prepare("UPDATE market SET data=?").run(JSON.stringify(state));
  const url=new URL("https://example.test/api");
  const tokens=state.users.map((_,index)=>{
    const token=crypto.randomUUID();
    sql.prepare("INSERT INTO sessions VALUES(?,?,?)").run(require("node:crypto").createHash("sha256").update(token).digest("hex"),index,Date.now()+60000);
    return token;
  });
  async function call(i,body={},status=200){
    const response=await market.api(new Request(url,{method:"POST",headers:{"content-type":"application/json","x-pasar":"1",origin:url.origin,cookie:"__Host-pasar="+tokens[i]},body:JSON.stringify(body)}),url);
    const out=await response.json();
    assert.equal(response.status,status,JSON.stringify(out.error||body.action));
    return out;
  }
  const img="data:image/png;base64,"+require("node:fs").readFileSync("public/c0.png").toString("base64");
  for(const action of ["cart","fav","address","quote","checkout"])
    await call(0,{action},403);
  await call(1,{action:"places"},403);

  assert.equal((await call(1)).products[0].pickupReady,false);
  await call(1,{action:"pickup",pickup:"-6,106"},400);
  await call(0,{action:"pickup",pickup:"-96,106"},400);
  await call(1,{action:"cart",id:0,delta:1});
  const quote={action:"quote",cart:'{"0":1}',recipient:"Penerima",address:"Rumah",destination:"-6.02,106",method:"COD"};
  assert.match((await call(1,quote,400)).error,/titik jemput/);
  await call(0,{action:"pickup",pickup:"-6, 106",pickupAddress:"Gerbang toko"});
  await call(0,{action:"pickup",pickup:"-5,106",pickupAddress:"Lokasi kedua"});
  const restored=await call(0,{action:"pickup",pickup:"-6,106",pickupAddress:"Gerbang toko"});
  assert.deepEqual(restored.u.pickupHistory.map(x=>x.address),["Gerbang toko","Lokasi kedua"]);
  const refreshed=await call(1);
  assert.ok(!JSON.stringify(refreshed).includes("Lokasi kedua"));
  assert.equal(refreshed.products[0].pickupReady,true);
  assert.equal(refreshed.products[0].pickup,undefined);
  await call(1,{...quote,recipient:" "},400);
  await call(1,{...quote,destination:""},400);
  const legacy=await call(1,{action:"address",address:"Alamat lama"});
  assert.equal(legacy.u.recipient,legacy.u.name);
  const saved=await call(1,{action:"address",recipient:"Nama lain",address:"Alamat manual"});
  assert.equal(saved.u.recipient,"Nama lain");
  assert.equal(saved.u.destination,"");
  assert.equal((await call(1,quote)).rows[0].fee,4000);
  await call(1,{action:"cart",id:0,delta:-1});
  await call(0,{action:"dispatch",bank:"Bank test",pickup:"-6,106"});
  const seller=await call(0,{action:"pickup",pickup:"-6,106"});
  assert.equal(seller.u.address,"Alamat pribadi");
  assert.equal(seller.u.pickupAddress,"Gerbang toko");
  assert.equal(seller.u.bank,"Bank test");
  assert.ok(!seller.u.qris);
  for(const method of ["COD","Transfer","Transfer"]){
    sql.exec("UPDATE limits SET expires=0"); // Jendela uji terpisah per metode pembayaran.
    await call(1,{action:"cart",id:0,delta:1});
    const data={cart:'{"0":1}',recipient:"Penerima",address:"Rumah",destination:"-6.02,106",method};
    for(const invalid of ["QRIS","QRIS Xendit","VA Xendit"]){
      await call(1,{...data,method:invalid,action:"quote"},400);
      await call(1,{...data,method:invalid,action:"checkout",signature:"stale"},400);
    }
    const q=await call(1,{...data,action:"quote"});
    assert.equal(q.rows[0].total,14000);
    await call(1,{...data,signature:"invalid",action:"checkout"},400);
    const {orders}=await call(1,{...data,signature:q.signature,action:"checkout"});
    const id=orders[0].id;
    assert.equal(orders[0].recipient,"Penerima");
    assert.equal(orders[0].address,"Rumah");
    assert.equal((await call(0)).orders[0].recipient,"Penerima");
    assert.equal((await call(0)).orders[0].id,id);
    assert.match((await call(0)).notices[0].label,/Pesanan baru/);
    const locked=async()=>{
      assert.equal((await call(0)).products[0].blockingOrder,id);
      assert.match((await call(0,{action:"deleteProduct",id:0},400)).error,/masih dipesan/);
    };
    await locked();
    const step=(actor,n,status)=>call(actor,{id,action:"step",n},status);
    if(method!=="COD"){
      await step(0,1,400);
      await call(1,{action:"pay",id,reference:"TEST"});
      await locked();
      await call(1,{action:"approve",id},400);
      if(orders.some(x=>x.method==="Transfer"&&x.payment==="paid")){
        await call(0,{action:"approve",id},400);
        await call(0,{action:"reject",id});
        await call(1,{action:"pay",id,reference:"TEST-2"});
      }
      await call(0,{action:"approve",id});
    }
    await step(0,1); await step(0,2);
    for(const driver of [2,3])assert.match((await call(driver)).notices[0].label,/mencari kurir/);
    assert.match((await call(1)).notices[0].label,/Siap dijemput/);
    await call(2,{action:"availability",online:false});
    assert.ok(!(await call(2)).orders.some(o=>o.offer));
    await call(2,{action:"claim",id},400);
    await call(1,{action:"availability",online:true},400);
    await call(2,{action:"cart",id:0,delta:1},403);
    await call(2,{action:"availability",online:true});
    await call(3,{action:"availability",online:true});
    await call(3,{action:"decline",id});
    assert.ok(!(await call(3)).orders.some(o=>o.offer));
    const offer=(await call(2)).orders[0];
    assert.ok(offer.offer && !offer.recipient && !offer.destination && !offer.address && !offer.messages);
    await call(2,{action:"claim",id});
    await call(3,{action:"claim",id},400);
    const gps=(i,op,extra={},status=200)=>call(i,{action:"tracking",id,op,...extra},status);
    await gps(3,"read",{},400);
    await gps(1,"start",{},400);
    const {token}=await gps(2,"start");
    const fix={pin:"-6.010001,106",accuracy:10,token};
    await gps(2,"update",{...fix,pin:"91,106"},400);
    await gps(2,"update",fix);
    assert.equal((await gps(1,"read")).pickup,true);
    assert.equal((await gps(0,"read")).pin,"-6.010001,106.000000");
    assert.ok(!JSON.stringify(await call(1)).includes("-6.010001"));
    await call(3,{action:"chat",id,text:"test"},400);
    await call(2,{action:"chat",id,text:"Sudah tiba"});
    assert.equal((await call(1)).orders[0].messages[0].text,"Sudah tiba");
    await call(1,{action:"social",op:"message",peer:2,text:"Halo"});
    await step(0,3,400);
    await call(2,{action:"arrive",id,n:3});
    await step(2,3); await step(2,4);
    assert.equal((await gps(1,"read")).pickup,false);
    assert.match((await call(1)).notices[0].label,/Sedang diantar/);
    await call(2,{action:"arrive",id,n:5});
    await step(1,5,400);
    const handoff={action:"delivered",id,receivedBy:"Penerima paket",img};
    await call(1,handoff,400);
    await call(2,{...handoff,img:"invalid"},400);
    await call(2,handoff);
    assert.deepEqual(await gps(1,"read"),{ended:true});
    assert.ok(!market.livePins.has(id));
    await locked();
    await call(2,handoff,400);
    assert.equal((await call(1,{action:"proof",id})).img,img);
    await call(3,{action:"proof",id},400);
    const review={action:"review",id,target:"store",stars:5,review:"Baik"};
    await call(1,review,400);
    await step(1,5);
    assert.equal((await call(0)).products[0].blockingOrder,undefined);
    await call(0,review,400);
    await call(1,{...review,stars:6},400);
    await call(1,review);
    await call(1,review,400);
    await call(1,{...review,target:"courier"});
    await call(1,{action:"social",op:"rate",target:"product:0",stars:4,text:"Bagus"});
    assert.equal((await call(0)).orders[0].times.length,6);
    await call(1,{action:"settle",id},400);
    await call(method==="COD"?0:2,{action:"settle",id});
  }
  assert.equal((await call(0)).products[0].stock,47);
  // SQLite in memory only. Ordinary products must not become food listings.
  assert.equal((await call(1)).products.filter(p=>p.food).length,0);
  await call(1,{action:"kitchen",open:true},400);
  await call(0,{action:"kitchen",open:true});
  await call(0,{action:"product",food:"Camilan",cat:"2",prep:"10",name:"Uji",desc:"Uji",price:"10000",stock:"4",img});
  await call(1,{action:"cart",id:0,delta:1});
  await call(1,{action:"cart",id:1,delta:1});
  const food={basket:"food",cart:'{"1":1}',destination:"-6.02,106",recipient:"Penerima",address:"Uji",method:"COD",kitchenNote:"Tanpa saus"};
  await call(0,{action:"kitchen",open:false});
  await call(1,{...food,action:"quote"},400);
  await call(0,{action:"kitchen",open:true});
  const {signature}=await call(1,{...food,action:"quote"});
  const receipt=await call(1,{...food,action:"checkout",signature});
  const id=receipt.orders[0].id;
  assert.deepEqual(receipt.u.foodCart,{});
  assert.deepEqual(receipt.u.cart,{"0":1});
  assert.equal((await call(0)).orders[0].kitchenNote,food.kitchenNote);
  await call(0,{action:"step",id,n:1,prep:0},400);
  await call(0,{action:"step",id,n:1,prep:12});
  assert.equal((await call(1)).orders[0].prep,12);
  await call(0,{action:"step",id,n:2});
  assert.equal((await call(2)).orders[0].food,true);
  const claimed=await call(2,{action:"claim",id});
  assert.equal(claimed.orders[0].kitchenNote,undefined);
  await call(2,{action:"step",id,n:3});
  await call(2,{action:"step",id,n:4});
  await call(2,{action:"delivered",id,receivedBy:"Pembeli"});
  await call(1,{action:"step",id,n:5});
  assert.equal((await call(0)).orders[0].times.length,6);
  await call(1,{action:"social",op:"support",peer:2,text:"Bantuan"});
  assert.equal((await call(2)).community.support.length,0);
  assert.equal((await call(3)).community.support[0].customer,1);
  await call(3,{action:"social",op:"support",peer:1,text:"Balasan"});
  assert.equal((await call(1)).community.support[1].agent,true);
  assert.equal((await call(1)).notices[0].view,"support");
  await call(1,{action:"social",op:"message",peer:0,text:"Halo"});
  assert.equal((await call(0)).notices[0].view,"dm");
  sql.exec("UPDATE limits SET expires=0");
  const pulse=(actor,peer,opts={})=>call(actor,{action:"room",peer,op:"pulse",...opts});
  const mid=(await pulse(0,1)).list.at(-1).mid;
  await pulse(0,1,{seen:mid,typing:true});
  const ack=await pulse(1,0);
  assert.ok(ack.typing&&ack.list.at(-1).seen);
  assert.equal((await pulse(2,0)).list.length,0);
  const dm={action:"social",op:"message",peer:1};
  await call(0,{...dm,file:"data:image/jpeg;base64,AAAA"},400);
  const clip="data:audio/webm;base64,"+Buffer.concat([Buffer.from("1a45dfa3","hex"),Buffer.alloc(32)]).toString("base64");
  const attachment=(await call(0,{...dm,file:clip})).community.messages.at(-1);
  const open={action:"room",op:"file",peer:0,file:attachment.file};
  assert.equal((await call(1,open)).src,clip);
  await call(2,open,400);
  await call(1,{action:"social",op:"block",peer:0});
  await call(0,{...dm,text:"Tidak boleh"},400);
  await call(1,open,400);
  await call(1,{action:"report",kind:"user",target:0,reason:"Uji"});
  await call(1,{action:"social",op:"unblock",peer:0});
  await call(0,{...dm,text:"Dibuka kembali"});
  assert.deepEqual((await call(1,{action:"nearby",position:"-6,106"})).shops,[{id:0,meters:0}]);
  assert.deepEqual((await call(1,{action:"nearby",position:"-6.19,106"})).shops,[]);
  await call(1,{action:"nearby",position:"91,105"},400);
  // Simulasikan jendela waktu baru untuk pengujian pengelolaan katalog.
  sql.exec("UPDATE limits SET expires=0");
  const discount={action:"discount",id:0,off:10};
  await call(1,discount,400);
  await call(0,{...discount,off:100},400);
  const original=await call(1,quote);
  await call(0,discount);
  assert.equal((await call(1)).products[0].price,9000);
  assert.equal((await call(1)).notices[0].view,"detail");
  await call(0,{...discount,off:20});
  assert.equal((await call(1,quote)).rows[0].total,12000);
  await call(1,{...quote,action:"checkout",signature:original.signature},400);
  assert.equal((await call(0,{...discount,off:0})).products[0].price,10000);
  const fresh=await call(1,quote);
  const pending=await call(1,{...quote,action:"checkout",signature:fresh.signature});
  assert.equal((await call(0)).products[0].blockingOrder,pending.orders[0].id);
  await call(1,{action:"cancel",id:pending.orders[0].id});
  assert.equal((await call(0)).products[0].blockingOrder,undefined);
  await call(1,{action:"cart",id:0,delta:1});
  await call(1,{action:"fav",id:0});
  await call(1,{action:"deleteProduct",id:0},400);
  await call(0,{action:"deleteProduct",id:0});
  const after=await call(1);
  assert.deepEqual(after.u.cart,{});
  assert.deepEqual(after.u.fav,[]);
  assert.equal(after.orders.at(-1).items[0].price,10000);
  await call(1,{action:"cart",id:0,delta:1},400);
  await call(0,discount,400);
  market.ctx.waitUntil=()=>{};
  market.mail.smtp=true;
  let token;
  market.resetMail=async(_,to,text)=>{
    assert.equal(to,state.users[1].email);
    token=text.match(/#reset=([a-f0-9]{64})/)[1];
  };
  const request={action:"forgot",email:state.users[1].email};
  assert.deepEqual(await call(9,{...request,email:"unknown@example.test"}),await call(9,request));
  const reset={action:"reset",password:"Valid1!",token};
  await call(9,request);
  await call(9,reset,400);
  reset.token=token;
  await call(9,{...reset,password:"abc"},400);
  await call(9,reset);
  await call(9,reset,400);
  assert.equal((await call(1)).id,null);
  assert.equal((await call(9,{action:"login",email:request.email,password:reset.password})).id,1);
  await call(9,request);
  sql.exec("UPDATE resets SET expires=0");
  await call(9,{...reset,token},400);
});

test("Saran Google Maps dan pin memakai satu sesi dan kunci server",async t=>{
  const {places}=await import("./src/places.mjs");
  const sessionToken=crypto.randomUUID();
  const check=(valid,msg)=>assert.ok(valid,msg);
  const calls=[];
  t.mock.method(global,"fetch",async(url,options)=>{
    calls.push({url,options});
    return Response.json(options.method==="POST"
      ?{suggestions:[{placePrediction:{placeId:"id_1",text:{text:"Lokasi"}}}]}
      :{formattedAddress:"Alamat",location:{latitude:-6,longitude:106}});
  });
  const result=await places("private",{input:"lokasi",sessionToken},check);
  const detail=await places("private",{placeId:result.items[0].placeId,sessionToken},check);
  assert.deepEqual(detail,{address:"Alamat",pin:"-6.000000,106.000000"});
  assert.equal(JSON.parse(calls[0].options.body).sessionToken,sessionToken);
  assert.equal(new URL(calls[1].url).searchParams.get("sessionToken"),sessionToken);
  assert.ok(calls.every(c=>c.options.headers["X-Goog-Api-Key"]==="private"&&!c.url.includes("private")));
});

test("Cari kecamatan dan desa dengan variasi ejaan",()=>{
  const vm=require("node:vm");
  const context=vm.createContext({});
  vm.runInContext(require("node:fs").readFileSync("public/wilayah.js","utf8"),context);
  const index=context.regionIndex(require("./public/wilayah-2025.json"));
  assert.match(context.findRegions(index,"ipuh")[0],/^Kec. Ipuh, Kabupaten Mukomuko/);
  assert.match(context.findRegions(index,"desa pulay payung ipuh kab mukomuko prov bengkulu")[0],/^Pulai Payung, Kec. Ipuh/);
});
