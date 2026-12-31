self.addEventListener("push",e=>e.waitUntil(self.registration.showNotification("PasarKita",{body:"Ada pembaruan. Buka aplikasi untuk melihatnya.",icon:"/icon-192.png",tag:"pasarkita"})));
self.addEventListener("notificationclick",e=>{
  e.notification.close();
  e.waitUntil(clients.openWindow("/?app=1"));
});
