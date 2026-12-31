const test = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { registerHooks } = require("node:module");

test("Empat peran melalui OTP dan transaksi PasarFood", async t => {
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
    transactionSync(fn){sql.exec("BEGIN");try{fn();sql.exec("COMMIT")}catch(e){sql.exec("ROLLBACK");throw e}}
  }},{DEVELOPER_TOTP:"A".repeat(32),DEVELOPER_ACCOUNT:"2:buyer@example.test",DEVELOPER_KEY:"a".repeat(32),KTP_KEY:"b".repeat(64)});
  const url=new URL("https://example.test/api"), cookies={};
  let code;
  market.mail.smtp=market.mail.providers.email=true;
  market.otp=require("./src/otp.js")(market.db,market.mail,async(_,email,text)=>{
    code=text.match(/\b\d{6}\b/)[0];
  });
  async function call(role,body={},status=200){
    const response=await market.api(new Request(url,{method:"POST",headers:{
      "content-type":"application/json","x-pasar":"1",origin:url.origin,cookie:cookies[role]||""
    },body:JSON.stringify(body)}),url);
    const data=await response.json();
    assert.equal(response.status,status,data.error||body.action);
    if(response.headers.has("set-cookie"))cookies[role]=response.headers.get("set-cookie").split(";")[0];
    return data;
  }
  for(const category of ["food","seller","buyer","courier"]){
    const {challenge}=await call(category,{action:"register",name:category,email:category+"@example.test",password:"Test123!",category});
    assert.ok(challenge);
    const {u}=await call(category,{action:"verify",challenge,code,category:"buyer"});
    assert.equal(u.category,category);
  }
  const dispatch={action:"dispatch",pickup:"-6,106",pickupAddress:"Dapur",bankName:"Bank",bankHolder:"Pengujian",bankNumber:"00000000"};
  const img="data:image/png;base64,"+require("node:fs").readFileSync("public/c0.png").toString("base64");
  const product={action:"product",name:"Uji",desc:"Uji",price:"12000",stock:"5",cat:"2",img};
  const dish={...product,food:"Camilan",prep:"10"};
  for(const role of ["food","seller"]){
    await call(role,{action:"shop",shop:role});
    await call(role,{...dispatch,bankNumber:""},400);
    await call(role,role==="food"?dish:product,400);
    await call(role,dispatch);
    await call(role,role==="food"?product:dish,400);
  }
  await call("seller",{action:"kitchen",open:true},400);
  await call("food",dish,400);
  await call("courier",{action:"availability",online:true},400);
  const admin={code:new (require("otpauth").TOTP)({secret:"A".repeat(32)}).generate(),action:"developer",secret:"a".repeat(32),op:"list"};
  await call("buyer",{...admin,code:""},400);
  await call("seller",admin,400);
  await call("buyer",{...admin,secret:"wrong"},400);
  assert.equal((await call("buyer")).u.developer,true);
  assert.equal((await call("food")).u.developer,undefined);
  const apply={holder:"Uji",channel:"ID_BCA",account:"12345678",action:"applyPartner",nik:"0".repeat(16),legalName:"Uji",legalAddress:"Alamat uji",photo:"data:image/jpeg;base64,/9j/2Q==",consent:true};
  await call("buyer",apply,400);
  for(const [target,role] of [[0,"food"],[1,"seller"],[3,"courier"]]){
    await call(role,apply);
    const list=await call("buyer",admin);
    assert.ok(!JSON.stringify(list).includes(apply.nik));
    assert.ok(!Buffer.from(sql.prepare("select body from partner_files where uid=?").get(target).body).includes(apply.nik));
    const req={...admin,target,revision:list.rows[target].revision,identity:true,bank:true};
    await call("buyer",{...req,op:"approve"},400);
    await call("courier",{...req,op:"inspect"},400);
    assert.equal((await call("buyer",{...req,op:"inspect"})).data.nik,apply.nik);
    if(role==="seller"){
      await call("buyer",{...req,op:"reject",note:"Ulangi"});
      assert.equal((await call(role)).u.review,"rejected");
      await call(role,apply);
      await call("buyer",{...req,op:"approve"},400);
      req.revision=(await call("buyer",admin)).rows[target].revision;
      await call("buyer",{...req,op:"inspect"});
    }
    if(role!=="courier")await call("buyer",{...req,op:"approve",bank:false},400);
    await call("buyer",{...req,op:"approve"});
    assert.equal((await call(role)).u.review,"approved");
    assert.equal(sql.prepare("select count(*) n from partner_files").get().n,0);
  }
  assert.equal((await call("seller",{...dispatch,bankNumber:"123456"})).u.review,"required");
  await call("seller",apply);
  sql.exec("UPDATE partner_files SET expires=0");
  await market.alarm();
  assert.equal((await call("seller")).u.review,"required");
  await call("food",dish);
  await call("buyer",{action:"report",kind:"product",target:0,reason:"Moderasi"});
  const reports=(await call("buyer",admin)).reports;
  assert.equal(reports.length,1);
  await call("buyer",{...admin,op:"hide",kind:"product",target:0});
  assert.equal((await call("buyer")).products[0].deleted,true);
  await call("buyer",{...admin,op:"release",kind:"product",target:0});
  await call("buyer",{...admin,op:"resolve",target:reports[0].id});
  await call("food",{action:"cart",id:0,delta:1},403);
  await call("food",{action:"availability",online:true},400);
  await call("buyer",{action:"cart",id:0,delta:1},400);
  await call("food",{action:"kitchen",open:true});
  await call("buyer",{action:"cart",id:0,delta:1});
  const order={action:"quote",basket:"food",cart:'{"0":1}',method:"COD",destination:"-6.02,106",recipient:"Uji",address:"Rumah"};
  const {signature}=await call("buyer",order);
  await call("food",{action:"kitchen",open:false});
  await call("buyer",{...order,action:"checkout",signature},400);
  await call("food",{action:"kitchen",open:true});
  const {orders}=await call("buyer",{...order,action:"checkout",signature});
  const id=orders[0].id;
  assert.equal((await call("seller")).orders.length,0);
  assert.equal((await call("food")).orders[0].id,id);
  await call("food",{action:"step",id,n:1,prep:15});
  await call("food",{action:"step",id,n:2});
  assert.equal((await call("courier",{action:"availability",online:true})).orders[0].offer,true);
  await call("buyer",{...admin,op:"ban",target:0},400);
  await call("buyer",{...admin,op:"suspend",target:1});
  await call("seller",{action:"stock",id:0,stock:1},401);
  await call("buyer",{...admin,op:"restore",target:1});
  const state=JSON.parse(sql.prepare("SELECT data FROM market WHERE id=1").get().data);
  state.orders.unshift({...state.orders[0],method:"Transfer",payment:"paid",times:Array(6).fill(Date.now()),id:9999,courier:3,fee:12000});
  sql.prepare("UPDATE market SET data=? WHERE id=1").run(JSON.stringify(state));
  await call("buyer",{...admin,op:"fund",target:9999,fee:12000});
  await call("buyer",{...admin,op:"fund",target:9999,fee:12000},400);
  await call("courier",{action:"settle",id:9999},400);
  const withdraw={action:"withdraw",amount:12000,account:"99999999"};
  await call("courier",withdraw,400);
  market.config43.PAYOUT_ENABLED="yes";market.config43.FINANCE_MODE="sandbox";market.config43.XENDIT_KEY="xnd_development_test";
  let requests=0;
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    requests++;const body=JSON.parse(opts.body);
    if(body.channel_properties.account_number!=="12345678")return Response.error();
    return Response.json({...body,id:"payout-123",status:"SUCCEEDED"});
  });
  const result=await call("courier",withdraw);
  assert.equal(result.u.wallet.history[0].status,"SUCCEEDED");
  await call("courier",withdraw,400);assert.equal(requests,1);
  market.ctx.storage.setAlarm=async()=>{};
  await call("buyer",{action:"cart",id:0,delta:1});
  const testOrder={...order,method:"QRIS Xendit"};
  const draft=await call("buyer",testOrder);
  const invoice=(await call("buyer",{...testOrder,action:"checkout",signature:draft.signature})).orders[0];
  await call("buyer",{action:"pay",id:invoice.id,reference:"manual"},400);
  await call("food",{action:"step",id:invoice.id,n:1,prep:15},400);
  globalThis.fetch.mock.mockImplementation(async(url,opts)=>{
    const body=JSON.parse(opts.body);
    return Response.json({...body,id:"invoice-1",status:"PAID",paid_amount:body.amount});
  });
  await market.alarm();
  assert.equal((await call("buyer")).orders[0].payment,"paid");
  await call("food",{action:"askRefund",id:invoice.id},400);
  await call("buyer",{action:"askRefund",id:invoice.id});
  await call("food",{action:"step",id:invoice.id,n:1,prep:15},400);
  assert.equal((await call("buyer",admin)).finance.refundPending,invoice.total);
  await call("buyer",{...admin,op:"confirmRefund",target:invoice.id,refundRef:"refund-123"},400);
});
test("Batas waktu dapur lintas hari dan zona",async()=>{
  const {accepting,schedule}=await import("./src/kitchen.mjs");
  const h=schedule({start:"22:00",end:"02:00",zone:7},assert.ok);
  const open=(hour,zone=7)=>accepting({foodOpen:true,hours:{...h,zone}},Date.UTC(2026,1,1,hour));
  assert.equal(open(14),false);
  assert.equal(open(14,8),true);
  assert.equal(open(13,9),true);
  assert.equal(open(18),true);
  assert.equal(open(19),false);
  assert.throws(()=>schedule({...h,end:"24:00"},assert.ok));
});
