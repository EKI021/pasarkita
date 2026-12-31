import crypto from "node:crypto";
import {sandbox} from "./finance.mjs";
export const canPay=env=>env.PAYOUT_ENABLED==="yes"&&sandbox(env);
const selling=(s,id)=>["seller","food"].includes(s.users[id].category);
const available=(s,id)=>selling(s,id)?s.orders.filter(o=>o.owner===id&&o.invoice&&o.funded&&o.payment==="paid"&&!o.cancel&&!o.saleTransfer&&o.times.length===6):s.orders.filter(o=>o.courier===id&&o.payment==="paid"&&o.funded&&!o.transfer&&!o.settledAt&&!o.cancel&&o.method!=="COD"&&o.times.length===6);
export function wallet(s,id,env){
  return {ready:canPay(env),amount:available(s,id).reduce((n,o)=>n+(selling(s,id)?o.total-o.fee:o.fee),0),
    history:(s.payouts||[]).filter(p=>p.uid===id).slice(0,20)};
}
export function reserve(s,id,b,env,check){
  const u=s.users[id];
  check(canPay(env)&&(selling(s,id)||u.category==="courier")&&u.review==="approved"&&u.bank&&u.bankVerified,"Rekening atau layanan transfer belum aktif.");
  check(/^(?:ID_|BANK )?[a-z0-9_]+ \| \d{5,24} \| [^|]+$/i.test(u.bank),"Periksa kode bank dan rekening terverifikasi.");
  const amount=wallet(s,id,env).amount;
  check(Number.isSafeInteger(amount)&&amount>=10000&&amount===b.amount,"Minimal Rp10.000. Muat ulang saldo.");
  const ref="pk-"+crypto.randomUUID();
  const sale=selling(s,id);
  for(const o of available(s,id))o[sale?"saleTransfer":"transfer"]=ref;
  const record={ref,sale,uid:id,amount,status:"PENDING",time:Date.now()};
  (s.payouts??=[]).unshift(record);
  return {...record,bank:u.bank};
}
export async function sendTransfer(p,env,send=fetch){
  if(!sandbox(env))return null;
  const [bank,account_number,account_holder_name]=p.bank.split(" | ");
  const channel_code="ID_"+bank.toUpperCase().replace(/^ID_|^BANK /,"").trim();
  const headers={Authorization:"Basic "+Buffer.from(env.XENDIT_KEY+":").toString("base64"),"Content-Type":"application/json","Idempotency-key":p.ref};
  const body={reference_id:p.ref,channel_code,channel_properties:{account_number,account_holder_name},amount:p.amount,currency:"IDR",description:p.sale?"Penjualan PasarKita":"Ongkir PasarKita"};
  const res=await send("https://api.xendit.co/v2/payouts"+(p.provider?"/"+encodeURIComponent(p.provider):""),{method:p.provider?"GET":"POST",headers,body:p.provider?undefined:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(12000)});
  if(!res.ok)return null;
  const d=await res.json();
  if(!d.id||d.reference_id!==p.ref||d.amount!==p.amount||d.currency!=="IDR"||p.provider&&p.provider!==d.id)return null;
  return {provider:d.id,status:["SUCCEEDED","FAILED","CANCELLED"].includes(d.status)?d.status:"PENDING"};
}
export function reconcile(s,ref,result){
  const p=s.payouts.find(x=>x.ref===ref);
  if(!p||p.status!=="PENDING"||!result)return;
  Object.assign(p,result);
  for(const o of s.orders)if(p.sale&&o.saleTransfer===ref){
    if(p.status==="SUCCEEDED")o.saleSettledAt=Date.now();
    if(["FAILED","CANCELLED"].includes(p.status))delete o.saleTransfer;
  }else if(!p.sale&&o.transfer===ref){
    if(p.status==="SUCCEEDED")o.settledAt=Date.now();
    if(["FAILED","CANCELLED"].includes(p.status))delete o.transfer;
  }
}
