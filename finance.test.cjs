const test=require("node:test"),assert=require("node:assert/strict");
const env={XENDIT_KEY:"xnd_development_test",FINANCE_MODE:"sandbox",PAYOUT_ENABLED:"yes"};
const check=(ok,m)=>assert.ok(ok,m);
const order=()=>({id:1,total:42000,fee:12000,owner:0,buyer:2,courier:1,method:"VA Xendit",invoice:{ref:"abc"},items:[{id:0,qty:2}],times:[1],payment:"pending"});
test("Tagihan hanya memakai kunci uji, referensi, mata uang dan nominal tepat",async()=>{
 const {lookup,settleInvoice}=await import("./src/finance.mjs");
 const o=order(),s={products:[{stock:1}]};
 const send=patch=>async()=>Response.json({id:"inv",external_id:"abc",amount:42000,currency:"IDR",paid_amount:42000,status:"PAID",...patch});
 assert.equal(await lookup(o,{...env,XENDIT_KEY:"live"},send({})),null);
 for(const patch of [{amount:1},{currency:"USD"},{paid_amount:1},{external_id:"other"}])assert.equal(await lookup(o,env,send(patch)),null);
 const d=await lookup(o,env,send({status:"EXPIRED"}));
 settleInvoice(s,o,d,10);settleInvoice(s,o,d,11);
 assert.equal(s.products[0].stock,3);assert.ok(o.cancel);
});
test("Saldo toko dan kurir terpisah, tidak ada kredit ganda COD, gagal dan sukses",async()=>{
 const {reserve,reconcile,wallet}=await import("./src/payout.mjs");
 const {summary}=await import("./src/finance.mjs");
 const o={...order(),funded:1,payment:"paid",times:[1,2,3,4,5,6]};
 const s={orders:[o,{...o,method:"COD",invoice:null,funded:null}],users:["food","courier"].map(category=>({category,review:"approved",bankVerified:true,bank:"BCA | 123456 | Test"}))};
 const draw=()=>reserve(s,0,{amount:30000},env,check);
 const p=draw();assert.throws(draw);
 assert.equal(wallet(s,1,env).amount,12000);
 reconcile(s,p.ref,{status:"FAILED"});const retry=draw();
 reconcile(s,retry.ref,{status:"SUCCEEDED"});reconcile(s,retry.ref,{status:"FAILED"});
 assert.equal(summary(s).paidOut,30000);assert.equal(summary(s).merchant,0);
 assert.equal(summary(s).courier,12000);assert.throws(draw);
});
test("Refund independen hanya sekali, mengembalikan stok",async()=>{
 const {refund}=await import("./src/finance.mjs");
 const o={...order(),payment:"paid"},s={orders:[o],products:[{stock:0}]};
 refund(s,o,"askRefund",2,check);
 const complete=()=>refund(s,o,"confirmRefund",3,check,"test-123");
 complete();assert.throws(complete);assert.equal(s.products[0].stock,2);
});
test("Pembeli saja menerima URL pembayaran dan tautan asing diabaikan",async()=>{
 const {lookup}=await import("./src/finance.mjs");
 const {visibleOrders}=await import("./src/delivery.mjs");
 const o=order();
 const result=await lookup(o,env,async()=>Response.json({id:"abc",external_id:"abc",currency:"IDR",amount:o.total,status:"PENDING",invoice_url:"https://example.org"}));
 assert.equal(result.url,null);
 o.invoice.url="https://checkout.xendit.co/test";
 for(const id of [0,1,2])assert.equal(visibleOrders([o],id,[])[0].invoice.url,id===2?o.invoice.url:undefined);
});
