const test = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { registerHooks } = require("node:module");

test("Profil, privasi, dan pencabutan sesi terisolasi per akun", async t => {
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
    transactionSync(fn){fn()}
  }},{});
  const users=["buyer","seller"].map((category,i)=>({
    name:"Akun "+i,category,verifiedAt:1,shop:"",cart:{},fav:[],email:i+"@example.test"
  }));
  sql.prepare("UPDATE market SET data=?").run(JSON.stringify({users,products:[],orders:[]}));
  const url=new URL("https://example.test/api");
  const tokens=[0,0,1].map(i=>{
    const token=crypto.randomUUID();
    sql.prepare("INSERT INTO sessions VALUES(?,?,?)").run(require("node:crypto").createHash("sha256").update(token).digest("hex"),i,Date.now()+60000);
    return token;
  });
  async function call(i,body={},status=200){
    const response=await market.api(new Request(url,{method:"POST",headers:{"content-type":"application/json","x-pasar":"1",origin:url.origin,cookie:"__Host-pasar="+tokens[i]},body:JSON.stringify(body)}),url);
    assert.equal(response.status,status);
    return response.json();
  }
  const edit={action:"editProfile",name:"Profil baru",id:1,category:"seller",verifiedAt:0,email:"other@example.test"};
  await call(3,edit,401);
  await call(0,{...edit,img:"invalid"},400);
  await call(0,{...edit,name:"  "},400);
  const {u}=await call(0,edit);
  assert.equal(u.name,edit.name);
  for(const k of ["email","category","verifiedAt"])assert.equal(u[k],users[0][k]);
  assert.equal((await call(2)).u.name,users[1].name);
  await call(0,{action:"privacy",invites:false});
  await call(2,{action:"social",op:"invite",peer:0},400);
  await call(0,{action:"privacy",invites:true});
  await call(2,{action:"social",op:"invite",peer:0});
  assert.equal(u.sessionCount,2);
  assert.equal((await call(0,{action:"revokeOthers",id:1})).u.sessionCount,1);
  await call(1,edit,401);
  assert.equal((await call(2)).id,1);
  assert.equal((await call(0)).id,0);
});
