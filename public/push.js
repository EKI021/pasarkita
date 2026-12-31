self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
// A push and a polling fallback may describe the same event.
const displayed=new Set();
async function display(n){
  const tag=Number.isSafeInteger(n.seq)?"pk-"+n.seq:undefined;
  if(tag&&displayed.has(tag))return;
  if(tag)displayed.add(tag);
  try{
    if(tag&&self.registration.getNotifications&&(await self.registration.getNotifications({tag})).length)return;
    await self.registration.showNotification(n.title?"PasarKita · "+n.title:"PasarKita",{
      body:n.body||"Ada kabar baru di PasarKita.",icon:"/icon-192.png",lang:"id",
      ...(tag?{tag}:{}),vibrate:[160,80,160]
    });
    if(displayed.size>200)displayed.delete(displayed.values().next().value);
  }catch(e){displayed.delete(tag);throw e}
}
async function acceptPush(notice){
  let failed=false;
  try{await display(notice)}catch{failed=true}
  if(notice.k){
    try{
      await fetch("/api",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json","X-Pasar":"1"},
        body:JSON.stringify({action:"mobilePush",op:"received",k:notice.k,failed})});
    }catch{}
  }
  if(failed)throw Error("Notifikasi gagal ditampilkan");
}
self.addEventListener("push",event=>{
  const text=event.data?.text();
  let notice={body:text};
  try{
    const value=JSON.parse(text);
    if(typeof value?.body==="string")notice=value;
  }catch{}
  event.waitUntil(acceptPush(notice));
});
self.addEventListener("message",event=>{
  if(event.data?.type==="pk-fallback"&&event.source&&new URL(event.source.url).origin===self.location.origin)
    event.waitUntil(display(event.data.notice));
});
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    const app=windows.find(w=>new URL(w.url).pathname==="/");
    if(app){
      try{
        await app.focus();
        app.postMessage("pasar-alerts");
        return;
      }catch{}
    }
    await self.clients.openWindow("/?app=1&alerts=1");
  })());
});
