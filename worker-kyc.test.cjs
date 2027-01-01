const test=require('node:test'),assert=require('node:assert/strict');
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
test("Worker SQLite: pengajuan foto PasarFood",async t=>{
 const script=require("esbuild").buildSync({stdin:{resolveDir:__dirname,contents:`
 import {Market} from "./src/index.mjs";
 globalThis.fetch=async (endpoint,options)=>{
   if(endpoint.startsWith("https://router.project-osrm.org/"))return Response.json({code:"Ok",routes:[{distance:13000,duration:1300,geometry:{coordinates:[[106,-6],[106,-6.1]]}}]});
   if(endpoint!=="https://fcm.googleapis.com/fcm/send/test"||options.headers["content-encoding"]!=="aes128gcm")throw Error("Unexpected push");
   return new Response(null,{status:201});
 };
 import crypto from "node:crypto";
 export class Fixture extends Market{
   async fetch(request){
     const db=this.db;
     if(!db.prepare("SELECT id FROM sessions LIMIT 1").get()){
     const user={pickup:"-6,106",name:"Test",verifiedAt:1,shop:"Uji",bank:"BCA | 000000 | Test",category:"food",review:"required",fav:[],cart:{}};
     db.prepare("UPDATE market SET data=?").run(JSON.stringify({users:[user,{name:"Admin",category:"buyer",verifiedAt:1,email:"test@example.test",cart:{},fav:[]},{name:"Driver",category:"travelDriver",verifiedAt:1,review:"approved",online:true,vehicle:"Mobil",plate:"AA",phone:"0800000000",cart:{},fav:[]}],products:[],orders:[]}));
     db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(crypto.createHash("sha256").update("test").digest("hex"),0,Date.now()+60000);
     db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(crypto.createHash("sha256").update("admin").digest("hex"),1,Date.now()+60000);
     db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(crypto.createHash("sha256").update("driver").digest("hex"),2,Date.now()+60000);
     }
     return super.fetch(request);
   }
 }
 export default {fetch(r,e){return e.STORE.get(e.STORE.idFromName("test")).fetch(r)}};
 `},banner:{js:"import {createRequire} from \"node:module\";const require=createRequire('/worker.mjs');"},format:"esm",bundle:true,platform:"node",external:["cloudflare:*"],write:false}).outputFiles[0].text;
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script,compatibilityDate:"2026-10-01",compatibilityFlags:["nodejs_compat"],durableObjects:{STORE:{className:"Fixture",useSQLite:true}},bindings:{DEVELOPER_TOTP:"A".repeat(32),KTP_KEY:"a".repeat(64),DEVELOPER_KEY:"b".repeat(64),DEVELOPER_ACCOUNT:"1:test@example.test"}}));
 t.after(()=>mf.dispose());
 const photo=Buffer.concat([Buffer.from("ffd8ff","hex"),Buffer.alloc(810000),Buffer.from("ffd9","hex")]);
 async function call(body,actor="test",status=200){
 const r=await mf.dispatchFetch("https://example.test/api",{method:"POST",headers:{"content-type":"application/json",origin:"https://example.test","x-pasar":"1",cookie:"__Host-pasar="+actor},body:JSON.stringify(body)});
 const d=await r.json();assert.equal(r.status,status,d.error);return d;
 }
 const socket=(origin,cookie)=>mf.dispatchFetch("https://example.test/chat-live",{headers:{Upgrade:"websocket",origin,cookie:"__Host-pasar="+cookie}});
 assert.equal((await socket("https://invalid.test","test")).status,403);
 assert.equal((await socket("https://example.test","invalid")).status,403);
 const connection=await socket("https://example.test","test");
 assert.equal(connection.status,101);
 const ws=connection.webSocket;
 ws.accept();
 const hint=new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error("Tidak ada pembaruan chat")),3000);
   ws.addEventListener("message",e=>{clearTimeout(timer);resolve(e.data)});
 });
 await call({action:"social",op:"message",peer:0,text:"Halo"},"admin");
 assert.equal(await hint,"refresh");
 ws.close();
 assert.deepEqual((await call({action:"noticePref",kind:"chat",enabled:false})).u.muted,["chat"]);
 assert.equal((await call({})).notices[0].kind,"chat");
 await call({action:"noticePref",kind:"invalid",enabled:true},"test",400);
 const pushKey=await call({action:"mobilePush",op:"key"});
 assert.match(pushKey.key,/^[\w-]{87}$/);
 assert.deepEqual(await call({action:"mobilePush",op:"key"},"admin"),pushKey);
 await call({action:"mobilePush",op:"key"},"invalid",401);
 const c=require("node:crypto");
 const sub={endpoint:"https://fcm.googleapis.com/fcm/send/test",keys:{
   auth:c.randomBytes(16).toString("base64url"),p256dh:c.createECDH("prime256v1").generateKeys().toString("base64url")}};
 await call({action:"mobilePush",op:"on",sub});
 assert.equal((await call({})).u.pushActive,true);
 assert.equal((await call({},"admin")).u.pushActive,false);
 await call({action:"mobilePush",op:"test"});
 await call({action:"noticePref",kind:"chat",enabled:true});
 await call({action:"social",op:"message",peer:0,text:"Tes tanpa tab"},"admin");
 await new Promise(done=>setTimeout(done,1000));
 assert.match((await call({})).u.pushStatus.status,/Layanan push menerima/);
 await call({action:"mobilePush",op:"later"});
 assert.match((await call({})).u.pushStatus.status,/terjadwal/);
 await call({action:"mobilePush",op:"off"});
 assert.equal((await call({})).u.pushActive,false);
 const d=await call({action:"applyPartner",legalName:"Test",legalAddress:"Alamat uji",nik:"0".repeat(16),consent:true,photo:"data:image/jpeg;base64,"+photo.toString("base64")});
 assert.equal(d.u.review,"pending");
 const dish={action:"product",food:"Camilan",cat:"2",name:"Uji",desc:"Menu uji",price:"18000",stock:"25",prep:"20",img:"data:image/png;base64,"+require("node:fs").readFileSync("public/c0.png").toString("base64")};
 await call(dish,"test",400);
 const admin={action:"developer",code:new (require("otpauth").TOTP)({secret:"A".repeat(32)}).generate(),secret:"b".repeat(64),target:0,revision:d.u.revision};
 const inspect=await call({...admin,op:"inspect"},"admin");
 assert.equal(inspect.data.name,"Test");
 assert.ok(inspect.data.photo.endsWith(photo.toString("base64").slice(-32)));
 await call({...admin,op:"approve",identity:true,bank:true},"admin");
 const published=await call(dish);
 assert.equal(published.u.review,"approved");
 assert.equal(published.products[0].name,"Uji");
 const rates={base:6000,special:null,from:"",to:"",version:0};
 await call({...admin,op:"travelRates",rates},"driver",400);
 const before=await call({...admin,op:"list"},"admin");
 assert.equal(before.travelRates.rate,5000);
 await call({...admin,op:"travelRates",rates},"admin");
 await call({...admin,op:"travelRates",rates},"admin",400);
 const quote=await call({action:"travel",op:"route",origin:"A",destination:"B",start:"-6,106",finish:"-6.1,106",price:"15000"},"admin");
 const ride=await call({action:"travel",op:"request",quoteId:quote.quoteId,price:1},"admin");
 assert.equal(ride.u.travel.trip.price,quote.price);
 assert.equal(quote.price,42000);
 assert.equal((await call({},"driver")).notices[0].view,"travel");
 await call({...admin,op:"travelRates",rates:{...rates,version:1,base:5000}},"admin");
 assert.equal((await call({},"admin")).u.travel.trip.price,42000);
 const tripId=ride.u.travel.trip.id;
 assert.equal((await call({},"driver")).u.travel.offers[0].start,undefined);
 for(const [op,actor] of [["accept","driver"],["arrive","driver"],["board","admin"],["finish","driver"]])
   await call({action:"travel",tripId,op,car:true},actor);
 assert.equal((await call({},"admin")).u.travel.history[0].state,"done");
});
