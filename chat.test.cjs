const test=require("node:test"),assert=require("node:assert/strict");
test("Sinyal suara hanya untuk dua peserta aktif dan dihapus saat ditutup",async()=>{
  const {room}=await import("./src/chat.mjs");
  const state={users:Array.from({length:3},()=>({verifiedAt:1})),social:{messages:[{from:1,to:0},{from:0,to:1}]}};
  const mem=new Map();
  const run=(id,peer,op="pulse",type)=>room(mem,state,id,{op,peer,type,sdp:"v=0"},assert.ok,null,{TURN_URL:"turn:example.test",TURN_SECRET:"test-only"});
  assert.throws(()=>run(0,1,"ice"));
  run(1,0);run(0,1);
  assert.equal(run(0,1,"ice").iceServers.length,2);
  run(0,1,"signal","offer");
  assert.equal(run(1,0).signal.type,"offer");
  assert.ok(!run(2,0).signal);
  assert.throws(()=>run(2,0,"signal","answer"));
  run(1,0,"signal","answer");
  assert.equal(run(0,1).signal.type,"answer");
  run(0,1,"end");assert.ok(!run(1,0).signal);
});
