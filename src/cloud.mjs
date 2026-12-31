import {metrics} from "./ops.mjs";
import crypto from "node:crypto";

export async function snapshot(db,s){
  const m=metrics(s);
  const stamp=Date.now();
  await db.batch([
    db.prepare("INSERT OR REPLACE INTO totals(day,stamp,users,completed,sales,fees) VALUES(?,?,?,?,?,?)").bind(m.growth.at(-1).day,stamp,s.users.length,m.completed,m.sales,m.fees),
    ...m.growth.map(x=>db.prepare("INSERT OR REPLACE INTO signups(day,registrations) VALUES(?,?)").bind(x.day,x.n))
  ]);
}
// The application checks the active SQL record and moderation state before each read.
export async function media(bucket,prefix,bytes){
  if(!bucket)return bytes;
  const hash=crypto.createHash("sha256").update(bytes).digest("hex");
  const key=prefix+"/"+hash;
  try{
    const hit=await bucket.get(key);
    if(hit){
      const value=Buffer.from(await hit.arrayBuffer());
      if(crypto.createHash("sha256").update(value).digest("hex")===hash)return value;
    }
    await bucket.put(key,bytes);
  }catch{console.warn("R2 unavailable")}
  return bytes;
}
