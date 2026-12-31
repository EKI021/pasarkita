import crypto from "node:crypto";
export const sandbox=e=>e.FINANCE_MODE==="sandbox"&&/^xnd_development_/.test(e.XENDIT_KEY||"");
export const hosted=m=>["QRIS Xendit","VA Xendit"].includes(m);
export function prepareInvoice(o,time){
  o.invoice={ref:"pk-"+crypto.randomUUID(),expires:time+3600000,next:time};
  o.payment="pending";
}
export async function lookup(o,e,send=fetch){
  if(!sandbox(e))return null;
  const q=o.invoice;
  const path=q.id?"/"+encodeURIComponent(q.id):q.started?"?external_id="+encodeURIComponent(q.ref):"";
  const res=await send("https://api.xendit.co/v2/invoices"+path,{
    method:path?"GET":"POST",redirect:"error",signal:AbortSignal.timeout(9000),
    headers:{Authorization:"Basic "+Buffer.from(e.XENDIT_KEY+":").toString("base64"),"Content-Type":"application/json"},
    body:path?undefined:JSON.stringify({external_id:q.ref,amount:o.total,currency:"IDR",description:"PasarKita #"+o.id,
      invoice_duration:3600,payment_methods:o.method==="QRIS Xendit"?["QRIS"]:["BCA","BNI","BRI","MANDIRI"]})
  });
  if(!path&&[400,401,403,422].includes(res.status))return {status:"REJECTED"};
  if(!res.ok)return null;
  const data=await res.json(),d=Array.isArray(data)?data.length===1?data[0]:null:data;
  if(!d?.id||d.external_id!==q.ref||d.amount!==o.total||d.currency!=="IDR"||q.id&&q.id!==d.id)return null;
  if(["PAID","SETTLED"].includes(d.status)&&d.paid_amount!==o.total)return null;
  if(!["PAID","SETTLED","EXPIRED","PENDING"].includes(d.status))return null;
  const url=new URL(d.invoice_url||"https://invalid.invalid");
  return {id:d.id,status:d.status,url:url.origin==="https://checkout.xendit.co"?url.href:null,expires:Date.parse(d.expiry_date)||q.expires};
}
export function settleInvoice(s,o,d,time){
  if(o.payment!=="pending"||o.cancel)return;
  const q=o.invoice;
  if(!d){q.issue=true;q.next=time+300000;return}
  Object.assign(q,d,{issue:false});
  if(d.status==="PENDING")return;
  delete q.url;
  if(["REJECTED","EXPIRED"].includes(d.status)){
    o.cancel=true;o.payment=d.status==="REJECTED"?"rejected":"expired";
    for(const i of o.items)if(!s.products[i.id].deleted)s.products[i.id].stock+=i.qty;
    return d.status==="REJECTED"?"Tagihan ditolak":"Tagihan kedaluwarsa";
  }
  o.payment="paid";o.paidAt=time;o.funded=time;
  return "Pembayaran uji terverifikasi";
}
export function refund(s,o,action,actor,check,reference){
  check(o?.invoice&&!o.cancel&&o.times.length===1,"Pesanan tidak dapat dikembalikan.");
  if(action==="askRefund"){
    check(o.payment==="paid"&&o.buyer===actor,"Permintaan tidak tersedia.");
    o.payment="refundPending";o.requestedAt=Date.now();return;
  }
  check(o.payment==="refundPending"&&actor!==o.buyer&&actor!==o.owner,"Perlu pemeriksaan independen.");
  if(action==="denyRefund"){o.payment="paid";return}
  check(action==="confirmRefund"&&typeof reference==="string"&&/^[\w-]{6,100}$/.test(reference)&&!s.orders.some(x=>x.refundRef===reference),"Periksa referensi refund.");
  o.refundRef=reference;o.payment="refunded";o.cancel=true;o.refundedAt=Date.now();
  for(const i of o.items)if(!s.products[i.id].deleted)s.products[i.id].stock+=i.qty;
}
export function summary(s){
  const totals={pending:0,refundPending:0,refunded:0,merchant:0,courier:0,inFlight:0,paidOut:0,held:0};
  for(const o of s.orders){
    if(["pending","refundPending","refunded"].includes(o.payment))totals[o.payment]+=o.total;
    if(o.cancel||o.payment!=="paid"||!o.funded)continue;
    if(o.times.length!==6){if(o.invoice)totals.held+=o.total;continue}
    if(o.invoice&&!o.saleTransfer)totals.merchant+=o.total-o.fee;
    if(!o.transfer&&!o.settledAt)totals.courier+=o.fee;
  }
  for(const p of s.payouts||[])if(["PENDING","SUCCEEDED"].includes(p.status))totals[p.status==="PENDING"?"inFlight":"paidOut"]+=p.amount;
  return totals;
}
