self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("push",event=>{
  event.waitUntil(self.registration.showNotification("PasarKita",{
    body:event.data?.text()||"Ada kabar baru di PasarKita.",
    icon:"/icon-192.png",lang:"id"
  }));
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
