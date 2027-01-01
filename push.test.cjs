const test=require("node:test"),assert=require("node:assert/strict");
const {DatabaseSync}=require("node:sqlite");
const {randomBytes,createECDH}=require("node:crypto");
test("Web Push terenkripsi, terikat sesi dan penerima, membersihkan endpoint mati",async t=>{
  const {initPush,pushAction,sendPush}=await import("./src/push.mjs");
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  db.exec("CREATE TABLE sessions(token TEXT PRIMARY KEY,id INTEGER,expires INTEGER)");
  initPush(db);
  const run=(session,op,sub)=>pushAction(db,session,{op,sub},assert.ok,"https://example.test");
  const key=await run("a","key");
  assert.equal(key.key.length,87);
  assert.deepEqual(await run("b","key"),key);
  const keys={auth:randomBytes(16).toString("base64url"),p256dh:createECDH("prime256v1").generateKeys().toString("base64url")};
  await assert.rejects(run("a","on",{keys,endpoint:"https://example.test/x"}));
  const sent=[];
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    assert.match(opts.headers.authorization,/^vapid /);
    assert.equal(opts.headers["content-encoding"],"aes128gcm");
    assert.equal(opts.redirect,"manual");
    assert.ok(opts.body.byteLength>100);
    sent.push(url.split("/").at(-1));
    return new Response(null,{status:url.endsWith("/b")?410:201});
  });
  for(const [i,name] of ["a","b","c","d","e"].entries()){
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(name,i,name==="d"?1:Date.now()+60000);
    await run(name,"on",{keys,endpoint:"https://web.push.apple.com/"+name});
  }
  await run("a","test");
  assert.deepEqual(sent,["a"]);
  sent.length=0;
  const events=new Map([["buyer",{view:"detail"}],["u1",{view:"orders"}]]);
  await sendPush(db,[{category:"buyer"},{category:"courier"},{category:"seller"},{category:"buyer"},{category:"buyer",banned:true}],events,"https://example.test");
  assert.deepEqual(sent.sort(),["a","b"]);
  assert.equal(db.prepare("SELECT * FROM devices WHERE session='b'").get(),undefined);
  sent.length=0;
  await sendPush(db,[{}, {}, {category:"seller"}],new Map([["u2",{view:"dm"}]]),"https://example.test");
  assert.deepEqual(sent,["c"]);
  db.exec("DELETE FROM sessions WHERE token='c'");
  await sendPush(db,[{}, {}, {category:"seller"}],new Map([["u2",{view:"dm"}]]),"https://example.test");
  assert.deepEqual(sent,["c"]);
  await sendPush(db,[{category:"buyer",muted:["promo"]}],events,"https://example.test");
  assert.deepEqual(sent,["c"]);
  await run("a","off");
  await assert.rejects(run("a","test"));
});
test("Service worker menampilkan notifikasi tanpa tab terbuka dan membuka pusat notifikasi",async()=>{
  const listeners={},received=[],opened=[];
  const self={addEventListener:(k,f)=>listeners[k]=f,registration:{showNotification:(title,opts)=>received.push([title,opts.body])},
    clients:{matchAll:async()=>[],openWindow:url=>opened.push(url)}};
  require("node:vm").runInNewContext(require("node:fs").readFileSync("public/push.js","utf8"),{self,URL});
  let task;const waitUntil=p=>task=p;
  await listeners.push({waitUntil,data:{text:()=>"Pesanan baru"}});
  await listeners.notificationclick({waitUntil,notification:{close(){}}});
  await task;
  assert.deepEqual(received,[["PasarKita","Pesanan baru"]]);
  assert.deepEqual(opened,["/?app=1&alerts=1"]);
});
test("Banner sistem untuk setiap urutan, tanpa duplikasi push dan cadangan",async()=>{
  const handlers={},shown=[];
  const self={location:{origin:"https://example.test"},addEventListener:(k,f)=>handlers[k]=f,
    registration:{showNotification:async(title,opts)=>shown.push([title,opts.body,opts.tag])}};
  require("node:vm").runInNewContext(require("node:fs").readFileSync("public/push.js","utf8"),{self,URL});
  const tasks=[], waitUntil=task=>tasks.push(task);
  const notice={seq:4,title:"Verifikasi",body:"Verifikasi mitra disetujui"};
  handlers.push({waitUntil,data:{text:()=>JSON.stringify(notice)}});
  handlers.message({waitUntil,source:{url:"https://example.test/"},data:{type:"pk-fallback",notice}});
  handlers.message({waitUntil,source:{url:"https://example.test/"},data:{type:"pk-fallback",notice:{...notice,seq:5}}});
  await Promise.all(tasks);
  assert.deepEqual(shown.map(x=>x[2]),["pk-4","pk-5"]);
  assert.equal(shown[0][0],"PasarKita · Verifikasi");
});
test("Uji tab tertutup menunggu jadwal, mencoba ulang gangguan sementara dan memeriksa konfirmasi sesi",async t=>{
  const {initPush,pushAction,flushPush}=await import("./src/push.mjs");
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  initPush(db);
  db.exec("CREATE TABLE sessions(token TEXT PRIMARY KEY,id INTEGER,expires INTEGER); INSERT INTO sessions VALUES('s',0,9999999999999)");
  const run=(op,sub)=>pushAction(db,"s",{op,sub},assert.ok,"https://example.test");
  await run("key");
  await run("on",{endpoint:"https://fcm.googleapis.com/fcm/send/abc",keys:{
    auth:randomBytes(16).toString("base64url"),p256dh:createECDH("prime256v1").generateKeys().toString("base64url")}});
  const sent=t.mock.method(globalThis,"fetch",async()=>new Response(null,{status:503}));
  const flush=()=>flushPush(db,[{}],"https://example.test");
  const due=()=>db.prepare("UPDATE push_jobs SET due=?").run(Date.now());
  await run("later");
  await flush();assert.equal(sent.mock.callCount(),0);
  due();await flush();
  const row=db.prepare("SELECT * FROM push_jobs").get();
  assert.equal(row.tries,1);assert.ok(row.due>Date.now());
  sent.mock.mockImplementation(async()=>new Response(null,{status:201}));
  due();await flush();
  assert.equal(sent.mock.callCount(),2);
  assert.equal(db.prepare("SELECT * FROM push_jobs").get(),undefined);
  const ack=session=>pushAction(db,session,{op:"received",k:row.k},assert.ok,"https://example.test");
  const status=()=>db.prepare("SELECT status FROM push_status WHERE session='s'").get().status;
  await ack("other");assert.match(status(),/Layanan push/);
  await ack("s");assert.match(status(),/Browser/);
  await run("later");db.exec("DELETE FROM sessions");due();await flush();
  assert.equal(sent.mock.callCount(),2);
});

test("Mode Android mengambil notifikasi hanya untuk sesi tujuan tanpa tab dan mengonfirmasi tampilan",async t=>{
  const {initPush,pushAction}=await import("./src/push.mjs");
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  initPush(db);
  db.exec("CREATE TABLE sessions(token TEXT PRIMARY KEY,id INTEGER,expires INTEGER); INSERT INTO sessions VALUES('s',0,9999999999999)");
  const call=(b,session="s")=>pushAction(db,session,b,assert.ok,"https://example.test");
  await call({op:"key"});
  await call({op:"on",wake:true,sub:{endpoint:"https://fcm.googleapis.com/fcm/send/test",keys:{
    auth:randomBytes(16).toString("base64url"),p256dh:createECDH("prime256v1").generateKeys().toString("base64url")}}});
  const sent=t.mock.method(globalThis,"fetch",async()=>new Response(null,{status:201}));
  await call({op:"test"});
  const opts=sent.mock.calls[0].arguments[1];
  assert.match(opts.headers.authorization,/^vapid /);
  assert.equal(opts.headers.Urgency,"high");
  assert.equal(opts.body,undefined);
  assert.deepEqual(await call({op:"collect"},"other"),{items:[]});
  const shown=[],handlers={};
  const self={clients:{matchAll:async()=>[]},addEventListener:(k,f)=>handlers[k]=f,
    registration:{showNotification:async(title,opts)=>shown.push({title,opts})}};
  const api=async(url,o)=>{
    assert.equal(url,"/api");assert.equal(o.credentials,"same-origin");
    return Response.json(await call(JSON.parse(o.body)));
  };
  require("node:vm").runInNewContext(require("node:fs").readFileSync("public/push.js","utf8"),{self,fetch:api,AbortSignal});
  let task;
  handlers.push({data:null,waitUntil:p=>task=p});await task;
  assert.equal(shown.length,1);assert.match(shown[0].title,/Uji notifikasi/);
  assert.equal(shown[0].opts.silent,false);
  assert.deepEqual(await call({op:"collect"}),{items:[]});
  assert.match(db.prepare("SELECT status FROM push_status").get().status,/tab tertutup/);
});
