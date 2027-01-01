const test=require("node:test"),assert=require("node:assert/strict");
const {DatabaseSync}=require("node:sqlite");
test("TravelKita · akses, privasi, pengemudi tunggal, tarif dan penyelesaian",async t=>{
  const {initTravel,travel,travelView}=await import("./src/travel.mjs");
  const db=new DatabaseSync(":memory:"); t.after(()=>db.close());
  db.exec("CREATE TABLE notices(seq INTEGER PRIMARY KEY,audience,label,view,ref,time)");
  initTravel(db);
  const car={category:"travelDriver",review:"approved",vehicle:"Mobil",plate:"AA",online:true,phone:"0800000000"};
  const s={users:[{category:"buyer"},car,{...car},{category:"seller"},{...car,review:"pending"},{...car,category:"courier",travelCar:true},{...car,online:false}],orders:[]};
  const check=ok=>assert.ok(ok);
  const run=(id,op,extra={})=>travel(db,s,id,{action:"travel",op,tripId:1,...extra},check,x=>x);
  const view=id=>travelView(db,s,id);
  const {saveQuote}=await import("./src/routes.mjs");
  const fresh=()=>saveQuote(db,0,{origin:"A",destination:"B",price:35000,start:"-6.000000,105.000000",finish:"-6.100000,105.000000",meters:13000,seconds:1300});
  const request={origin:"A",destination:"B",price:"20000",start:"-6,105",finish:"-6.1,105"};
  assert.throws(()=>run(3,"request",request));
  assert.throws(()=>run(0,"request",{...request,price:"-1"}));
  run(0,"request",fresh());
  assert.throws(()=>run(0,"request",request));
  assert.deepEqual(db.prepare("SELECT audience FROM notices ORDER BY audience").all().map(x=>x.audience),["u1","u2","u6"]);
  assert.equal(view(5),undefined);
  assert.throws(()=>run(5,"accept",{car:true}));
  assert.throws(()=>run(6,"accept",{car:true}));
  assert.equal(view(1).offers[0].start,undefined);
  assert.throws(()=>run(4,"accept",{car:true}));
  assert.throws(()=>run(1,"accept"));
  run(1,"accept",{car:true});
  assert.throws(()=>run(2,"accept",{car:true}));
  assert.throws(()=>run(1,"finish"));
  assert.throws(()=>run(2,"cancel"));
  assert.equal(view(1).trip.start,"-6.000000,105.000000");
  run(1,"arrive");run(0,"board");
  assert.throws(()=>run(0,"cancel"));
  run(1,"finish");
  assert.deepEqual(Object.keys(view(0).history[0].progress).sort(),["arrived","assigned","done","riding"]);
  assert.equal(view(0).history[0].price,35000);
  assert.equal(db.prepare("SELECT start FROM trips").get().start,null);
  assert.equal(s.orders.length,0);
  run(0,"request",fresh());run(0,"cancel",{tripId:2});
  run(0,"request",fresh());db.exec("UPDATE trips SET created=0");
  assert.equal(view(1).offers.length,0);
  assert.equal(view(0).history[0].state,"expired");
  assert.throws(()=>run(1,"accept",{car:true,tripId:3}));
});
test("Rute jalan, tarif minimum, lalu lintas dan kegagalan penyedia",async t=>{
 const warnings=t.mock.method(console,"warn",()=>{});
 const {roadQuote,travelPrice}=await import("./src/routes.mjs");
 const b={start:"-7,110",finish:"-7.01,110",origin:"A",destination:"B"};
 const check=(ok,msg)=>assert.ok(ok,msg);
 const env={};
 assert.equal(travelPrice(300,env).price,5000);
 const mock=t.mock.method(globalThis,"fetch",async()=>Response.json({code:"Ok",routes:[{distance:3250,duration:450,geometry:{coordinates:[[110,-7],[110,-7.01]]}}]}));
 const q=await roadQuote(b,env,check,String);
 assert.equal(q.price,10000);assert.equal(q.seconds,450);assert.equal(q.traffic,false);
 mock.mock.mockImplementation(async()=>Response.json({routes:[{summary:{lengthInMeters:3100,travelTimeInSeconds:560,trafficDelayInSeconds:80},legs:[{points:[{latitude:-7,longitude:110},{latitude:-7.01,longitude:110}]}]}]}));
 const live=await roadQuote(b,{...env,TOMTOM_API_KEY:"test"},check,String);
 assert.equal(live.traffic,true);assert.equal(live.delay,80);
 mock.mock.mockImplementation(async()=>new Response(null,{status:503}));
 await assert.rejects(roadQuote(b,env,check,String),/Rute mobil/);
 assert.deepEqual(warnings.mock.calls.map(c=>c.arguments),[["TravelKita","OSRM",503],["TravelKita","OSRM-DE",503]]);
});

test("Tarif TravelKita tiap 2 km, tanggal inklusif WIB dan pembaruan terlindungi",async t=>{
  const {travelPrice,setTravelRates}=await import("./src/routes.mjs");
  assert.deepEqual([1,1999,2000,2001,4000,4001].map(m=>travelPrice(m).price),[5000,5000,5000,10000,10000,15000]);
  const db=new DatabaseSync(":memory:");t.after(()=>db.close());
  db.exec("CREATE TABLE review_log(actor,subject,event,at)");
  const s={}, rates={base:5000,special:7500,from:"2027-01-01",to:"2027-01-02",version:0};
  const update=rates=>setTravelRates(db,s,1,{rates},assert.ok);
  assert.throws(()=>update({...rates,from:"2026-02-30"}));
  assert.throws(()=>update({...rates,base:-1}));
  update(rates);assert.throws(()=>update(rates));
  const price=iso=>travelPrice(2200,s.travelRates,Date.parse(iso)).price;
  assert.equal(price("2026-12-31T16:59:59Z"),10000);
  assert.equal(price("2026-12-31T17:00:00Z"),15000);
  assert.equal(price("2027-01-02T16:59:59Z"),15000);
  assert.equal(price("2027-01-02T17:00:00Z"),10000);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM review_log").get().n,1);
});

test("Alamat TravelKita dari indeks Indonesia tanpa Photon",async()=>{
  const vm=require("node:vm"),fs=require("node:fs");
  const lookup=vm.runInNewContext(fs.readFileSync("public/ride-places.js","utf8")+"\ntravelRegions",{fetch:async url=>({json:()=>JSON.parse(fs.readFileSync("public"+url.split("?")[0]))})});
  const [a]=await lookup("pulai payung ipuh muko muko bengkulu");
  assert.match(a.label,/Pulai Payung, Kec. Ipuh, Kabupaten Mukomuko/);
  assert.equal(a.pin,"-2.993610,101.490560");
  assert.equal((await lookup("kota bengkulu"))[0].pin,"-3.800440,102.265540");
});

test("TravelKita Pulai Payung–Sawah Lebar: cadangan saat layanan gagal dan pesan akses jalan",async t=>{
 const warnings=t.mock.method(console,"warn",()=>{});
 const {roadQuote}=await import("./src/routes.mjs");
 const b={start:"-2.993610,101.490560",finish:"-3.794720,102.286670",origin:"Pulai Payung",destination:"Sawah Lebar"};
 const quote=(allow)=>roadQuote(b,{},(ok,msg)=>assert.ok(ok,msg),String,allow);
 const calls=[];
 const mock=t.mock.method(globalThis,"fetch",async url=>{
   calls.push(url);
   if(calls.length===1)throw new Error("timeout");
   return Response.json({code:"Ok",routes:[{distance:171875.7,duration:7562.3,geometry:{coordinates:[[101.490476,-2.993729],[102.286621,-3.794987]]}}]});
 });
 const q=await quote();
 assert.equal(q.price,430000);assert.equal(q.meters,171876);
 assert.match(calls[1],/^https:\/\/routing\.openstreetmap\.de\/routed-car\//);
 mock.mock.mockImplementation(async()=>Response.json({code:"NoRoute"},{status:400}));
 await assert.rejects(quote(),/akses jalan/);
 assert.equal(mock.mock.callCount(),3);
 mock.mock.mockImplementation(async()=>new Response(null,{status:429}));
 await assert.rejects(quote(()=>false),/sementara tidak tersedia/);
 assert.equal(mock.mock.callCount(),4);
 assert.deepEqual(warnings.mock.calls.map(c=>c.arguments[2]),["Error",400,429]);
});

test("Worker TravelKita memakai fetch asli, menolak pengalihan dan mencoba rute cadangan",async t=>{
  const {Miniflare,convertV4MiniflareOptions}=require("miniflare");
  const script=require("esbuild").buildSync({
    stdin:{resolveDir:__dirname,contents:`
      import {roadQuote,travelSearch} from "./src/routes.mjs";
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      export default {async fetch(){
        try {
          const warnings=[];
          console.warn=(...args)=>warnings.push(args);
          const q=await roadQuote({start:"-2.99361,101.49056",finish:"-3.80044,102.26554"},{},check,String);
          await travelSearch({input:"Bengkulu"},check,String);
          return Response.json({price:q.price,warnings});
        }catch(e){return Response.json(e.message)}
      }};
    `},platform:"node",format:"esm",bundle:true,write:false
  }).outputFiles[0].text;
  const hosts=[];
  const mf=new Miniflare(convertV4MiniflareOptions({
    modules:true,script,compatibilityDate:"2026-10-01",compatibilityFlags:["nodejs_compat"],
    outboundService:req=>{
      const host=new URL(req.url).hostname;
      hosts.push(host);
      if(host==="router.project-osrm.org")return Response.redirect("https://unexpected.invalid/",302);
      if(host==="photon.komoot.io")return Response.json({features:[]});
      return Response.json({code:"Ok",routes:[{distance:170310,duration:7500,
        geometry:{coordinates:[[101.49056,-2.99361],[102.26554,-3.80044]]}}]});
    }
  }));
  t.after(()=>mf.dispose());
  assert.deepEqual(await (await mf.dispatchFetch("https://example.test/")).json(),{price:430000,warnings:[["TravelKita","OSRM",302]]});
  assert.deepEqual(hosts,["router.project-osrm.org","routing.openstreetmap.de","photon.komoot.io"]);
});
