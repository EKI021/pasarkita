const test=require("node:test"),assert=require("node:assert/strict");
test("GPS kedaluwarsa, token lama tidak dapat mengubah sesi baru",async()=>{
  const {track}=await import("./src/tracking.mjs");
  const s={users:[{},{},{}],orders:[{id:5,owner:0,buyer:1,courier:2,pickup:"0,0",destination:"0,1",times:[1,2,3]}]};
  const cache=new Map();
  const post=(op,token,at=0)=>track(cache,s,2,{op,token,id:5,pin:"0,0.01",accuracy:10},assert.ok,at);
  const old=post("start").token,token=post("start").token;
  assert.throws(()=>post("update",old));
  assert.equal(post("update",token).minutes,4);
  post("stop",old);
  assert.equal(post("read",null,44999).active,true);
  assert.equal(post("read",null,45000).active,false);
  assert.throws(()=>post("update",token,45001));
  const next=post("start").token;
  post("update",next);post("stop",next);
  assert.equal(post("read").active,false);
});
