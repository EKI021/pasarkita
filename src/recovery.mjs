// Temporary maintenance entry point only. Never imported by the public application.
import { DurableObject } from "cloudflare:workers";
import crypto from "node:crypto";
const digest=v=>crypto.createHash("sha256").update(v).digest();
export class Market extends DurableObject {
  async fetch(request){
    const storage=this.ctx.storage;
    const {RESTORE_KEY:key,RESTORE_BOOKMARK:bookmark,PAYOUT_ENABLED}=this.env;
    if(request.method!=="POST"||!key||key.length<48||PAYOUT_ENABLED==="yes"||
       !crypto.timingSafeEqual(digest(request.headers.get("Authorization")||""),digest("Bearer "+key)))
      return new Response("Maintenance",{status:503});
    const path=new URL(request.url).pathname;
    if(path==="/checkpoint")return Response.json({bookmark:await storage.getCurrentBookmark()});
    if(path==="/recover"&&bookmark&&await request.text()===bookmark){
      await storage.onNextSessionRestoreBookmark(bookmark);
      this.ctx.abort("Restore requested");
    }
    if(path==="/sanitize"){
      storage.transactionSync(()=>{
        for(const t of ["sessions","otp","registrations","factor","resets","partner_files"]){
          if(storage.sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name=?",t).toArray().length)
            storage.sql.exec("DELETE FROM "+t);
        }
        const s=JSON.parse(storage.sql.exec("SELECT data FROM market WHERE id=1").one().data);
        for(const u of s.users)if(u.review==="pending")u.review="required";
        storage.sql.exec("UPDATE market SET data=? WHERE id=1",JSON.stringify(s));
      });
      return Response.json({cleared:true});
    }
    return new Response("Maintenance",{status:503});
  }
}
export default {fetch(request,env){
  return env.MARKET.get(env.MARKET.idFromName(env.FINANCE_MODE==="sandbox"?"uji-finance-44":"utama")).fetch(request);
}};
