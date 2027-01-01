const test=require("node:test"),assert=require("node:assert/strict");
const {DatabaseSync}=require("node:sqlite");
test("Team IT · armada, batas waktu, akses terbatas, tugas ganda dan privasi",async t=>{
 const {fleet}=await import("./src/fleet.mjs"),{initTravel}=await import("./src/travel.mjs");
 const db=new DatabaseSync(":memory:");t.after(()=>db.close());initTravel(db);
 const now=2000000;
 const courier={category:"courier",online:true,name:"Kurir"};
 const s={users:[courier,{...courier,category:"travelDriver",review:"approved",phone:"private",vehicle:"car",plate:"AB"},
   {...courier,banned:true},{...courier,online:false},{category:"buyer"},courier],orders:[]};
 for(const [i,food] of [true,false].entries())s.orders.push({id:i,food,courier:0,times:[1,2,3,4,5],address:"private"});
 s.orders.push({courier:5,times:[1,2,3,4,5,6]},{courier:5,cancel:true,times:[1,2,3]},{times:[1,2,3]});
 db.exec("INSERT INTO trips(state,driver,created) VALUES ('riding',1,1),('done',1,1),('open',NULL,1),('open',NULL,2000000)");
 db.exec("INSERT INTO trip_progress VALUES(1,'riding',123)");
 const result=fleet(db,s,{},now);
 assert.deepEqual(result.stats,{total:5,working:2,ready:1,off:1,locked:1,waiting:2});
 assert.equal(result.drivers[0].jobs.length,2);
 assert.equal(result.drivers[1].jobs[0].at,123);
 assert(!JSON.stringify(result).includes("private"));
 assert.equal(fleet(db,s,{service:"food",query:"#0"},now).total,1);
 assert.equal(fleet(db,s,{service:"travel",status:"working"},now).total,1);
 s.users.push(...Array(30).fill(courier));
 assert.equal(fleet(db,s,{offset:1},now).drivers.length,15);
});
test("Rilis · bandingkan versi secara numerik dan cocokkan manifest",()=>{
 const fs=require("node:fs"),vm=require("node:vm");
 const {newer}=vm.runInNewContext(fs.readFileSync("public/release.js","utf8")+"\nappRelease",{
  window:{addEventListener(){}},setInterval(){},document:{querySelector(){},getElementById(){return this},addEventListener(){}}});
 assert(newer("4.10.0","4.9.9"));
 for(const x of ["4.7.9","4.8.0","4.8.x","5.0.0-beta"])assert(!newer(x,"4.8.0"));
 assert.equal(require("./public/version.json").version,require("./package.json").version);
});
