const test=require("node:test"),assert=require("node:assert/strict");
const {DatabaseSync}=require("node:sqlite");
const {TOTP}=require("otpauth");
const env={DEVELOPER_TOTP:"B".repeat(32),PAYOUT_ENABLED:"yes",FINANCE_MODE:"sandbox",XENDIT_KEY:"xnd_development_test-only"};
const check=(ok,msg)=>assert.ok(ok,msg);
test("TOTP wajib, terikat sesi dan tidak dapat dipakai ulang",async()=>{
  const {initOps,factor}=await import("./src/ops.mjs");
  const db=new DatabaseSync(":memory:");initOps(db);
  const now=1800000000000;
  const code=new TOTP({secret:env.DEVELOPER_TOTP}).generate({timestamp:now});
  const verify=(session,token,time=now)=>factor(db,env,1,session,token,check,time);
  assert.throws(()=>verify("first",""));
  verify("first",code);verify("first","");
  assert.throws(()=>verify("second",code));
  assert.throws(()=>verify("first",code,now+301000));db.close();
});
test("Moderasi, penanganan laporan, blokir, pemulihan dan transaksi aktif",async()=>{
  const {operate,report,initOps,restricted,overview}=await import("./src/ops.mjs");
  const db=new DatabaseSync(":memory:");initOps(db);db.exec("CREATE TABLE sessions(id INTEGER)");
  const s={users:[{cart:{0:1}},{}],orders:[],products:[{name:"x"}],social:{posts:[{}]}};
  const op=(action,target=0)=>operate(db,s,{target,kind:"product",op:action},check,()=>{},{admin:(_,i)=>i===1});
  report(db,s,1,{kind:"product",target:0,reason:"cek"},check,String);
  assert.equal(overview(db,s,{}).reports.length,1);
  op("hide");assert.ok(s.products[0].hidden);assert.deepEqual(s.users[0].cart,{});
  op("release");op("resolve",1);assert.equal(overview(db,s,{}).reports.length,0);
  op("ban");assert.ok(restricted(s.users[0]));op("restore");assert.ok(!restricted(s.users[0]));
  assert.throws(()=>op("ban",1));s.orders.push({buyer:0,times:[1]});assert.throws(()=>op("suspend"));db.close();
});
test("COD dan ongkir lunas tidak dapat dicairkan, saldo terkunci sampai status pasti",async()=>{
  const {wallet,reserve,reconcile,sendTransfer}=await import("./src/payout.mjs");
  const {fundable}=await import("./src/ops.mjs");
  const o={method:"QRIS",payment:"paid",courier:0,fee:10000,times:[1,2,3,4,5,6]};
  assert.ok(fundable(o));assert.ok(!fundable({...o,method:"COD"}));assert.ok(!fundable({...o,settledAt:1}));
  const s={users:[{category:"courier",review:"approved",bankVerified:true,bank:"ID_BCA | 123456 | Test"}],orders:[{...o,funded:2}]};
  const draw=()=>reserve(s,0,{amount:10000},env,check);
  const job=draw();assert.throws(draw);
  const send=async(url,opts)=>{
    assert.equal(opts.headers["Idempotency-key"],job.ref);
    assert.equal(JSON.parse(opts.body).channel_properties.account_number,"123456");
    return Response.json({id:"xx",reference_id:job.ref,currency:"IDR",amount:10000,status:"SUCCEEDED"});
  };
  reconcile(s,job.ref,null);assert.equal(wallet(s,0,env).amount,0);
  reconcile(s,job.ref,await sendTransfer(job,env,send));assert.ok(s.orders[0].settledAt);
  assert.throws(draw);
  s.orders.push({...o,funded:3});const retry=draw();reconcile(s,retry.ref,{status:"FAILED"});
  assert.equal(wallet(s,0,env).amount,10000);
});
test("D1 memuat agregat saja dan R2 memulihkan salinan rusak",async()=>{
  const {snapshot,media}=await import("./src/cloud.mjs");
  const db=new DatabaseSync(":memory:");db.exec(require("node:fs").readFileSync("analytics.sql","utf8"));
  await snapshot({prepare:q=>({bind:(...a)=>()=>db.prepare(q).run(...a)}),batch:ops=>ops.forEach(fn=>fn())},{users:[{verifiedAt:Date.now()}],orders:[]});
  assert.equal(db.prepare("select sum(registrations) n from signups").get().n,1);
  let copy;const bucket={get:async()=>new Response("wrong"),put:async(k,data)=>{copy=data}};
  await media(bucket,"images",Buffer.from("original"));assert.equal(copy.toString(),"original");db.close();
});
