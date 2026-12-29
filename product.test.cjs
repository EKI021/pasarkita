const test = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { registerHooks } = require("node:module");

test("Terbitkan Sembako dengan harga rupiah dan stok 50", async t => {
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
  const state = {users:[{name:"Toko",shop:"Ikan",category:"seller",cart:{},fav:[]}],products:[],orders:[]};
  sql.prepare("UPDATE market SET data=?").run(JSON.stringify(state));
  const url=new URL("https://example.test/api");
  const token=crypto.randomUUID();
  sql.prepare("INSERT INTO sessions VALUES(?,?,?)").run(require("node:crypto").createHash("sha256").update(token).digest("hex"),0,Date.now()+60000);
  const img="data:image/png;base64,"+require("node:fs").readFileSync("public/c0.png").toString("base64");
  async function publish(price,stock="50"){
    const req=new Request(url,{method:"POST",headers:{"content-type":"application/json","x-pasar":"1",origin:url.origin,cookie:"__Host-pasar="+token},
      body:JSON.stringify({action:"product",name:"Ikan",desc:"ikan laut segar",cat:"11",img,stock,price})});
    return (await market.api(req,url)).json();
  }
  for(const price of ["10.000","10000"]){
    const result=await publish(price);
    assert.equal(result.error,undefined);
    const p=result.products.at(-1);
    assert.deepEqual([p.price,p.stock,p.cat],[10000,50,11]);
  }
  for(const bad of ["10.00","0","1.000.000.001","1e4"]) assert.match((await publish(bad)).error,/Harga/);
  assert.match((await publish("10000","1000")).error,/Stok/);
  assert.equal(sql.prepare("SELECT count(*) n FROM images").get().n,2);
});
