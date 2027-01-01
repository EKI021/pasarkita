const mobilePush=(()=>{
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
  const install=ios&&!navigator.standalone&&!matchMedia("(display-mode: standalone)").matches;
  const supported=window.isSecureContext&&"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;
  let busy=false, hint="", owner, popup, timer;
  const opted=account=>"pk.device."+account;
  function remember(account,on){
    try{if(on)localStorage.setItem(opted(account),"1");else localStorage.removeItem(opted(account))}catch{}
  }
  function fallback(notice,account){
    if(!supported||Notification.permission!=="granted")return;
    setTimeout(async()=>{
      try{
        const reg=await navigator.serviceWorker.getRegistration();
        if(id===account&&u.pushActive&&reg?.active)reg.active.postMessage({type:"pk-fallback",notice});
      }catch{}
    },2200);
  }
  async function request(op,sub,wake){
    const r=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json","X-Pasar":"1"},
      body:JSON.stringify({action:"mobilePush",op,sub,wake})});
    const d=await r.json();
    if(!r.ok)throw Error(d.error||"Silakan masuk kembali.");
    return d;
  }
  async function configure(op,automatic=false){
    if(busy)return;
    const account=id;
    busy=true;
    hint="Memproses…";
    try{
      if(["on","repair","wake"].includes(op)){
        if(Notification.permission!=="granted"&&(automatic||await Notification.requestPermission()!=="granted")){
          hint="Izin belum diberikan. Periksa pengaturan notifikasi perangkat.";
          return;
        }
        await navigator.serviceWorker.register("/push.js",{updateViaCache:"none"});
        const reg=await navigator.serviceWorker.ready;
        const {key}=await request("key");
        const bytes=Uint8Array.from(atob(key.replace(/-/g,"+").replace(/_/g,"/")+"="),x=>x.charCodeAt(0));
        let sub=await reg.pushManager.getSubscription();
        if(sub&&(op==="repair"||!bytes.every((v,i)=>new Uint8Array(sub.options?.applicationServerKey)[i]===v))){
          await sub.unsubscribe();sub=null;
        }
        sub??=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
        if(id!==account)return;
        const wake=op==="wake"?!u.pushWake:!!u.pushWake;
        await request("on",sub.toJSON(),wake);
        remember(account,true);
        if(id===account)u.pushActive=true;
        hint="Aktif. Pilih uji 20 detik untuk memeriksa pengiriman di latar belakang.";
      }else if(op==="off"){
        await request("off");
        remember(account,false);
        if(id===account)u.pushActive=false;
        const reg=await navigator.serviceWorker.getRegistration();
        await (await reg?.pushManager.getSubscription())?.unsubscribe();
        hint="Notifikasi perangkat dimatikan.";
      }else if(op==="later"){
        await request("later");
        hint="Tutup tab sekarang tanpa keluar dari akun. Tunggu sekitar 20 detik, lalu periksa panel notifikasi.";
      }else{
        await request("test");
        hint="Diterima layanan push. Periksa pusat notifikasi ponsel.";
      }
    }catch(e){
      hint=e.name==="Error"?e.message:"Belum berhasil. Periksa koneksi dan izin notifikasi, lalu coba lagi.";
    }finally{
      busy=false;
      if(automatic&&id===account){
        if(!hint.startsWith("Aktif."))banner("Periksa izin dan sambungkan ulang notifikasi perangkat.");
        else hint="";
      }
      if(id===account&&!automatic){
        if(view==="alerts")await api(undefined,{},"alerts");
        else note(hint);
      }
    }
  }
  function settings(){
    let body;
    if(install)body="Di iPhone atau iPad dengan iOS 16.4 atau lebih baru, buka Safari → Bagikan → Tambahkan ke Layar Utama. Buka ikon PasarKita, lalu ketuk lonceng.";
    else if(!supported)body="Gunakan Chrome terbaru di Android atau aplikasi web di Layar Utama iPhone (iOS 16.4+).";
    else if(Notification.permission==="denied")body="Izinkan notifikasi PasarKita di pengaturan browser dan ponsel, lalu muat ulang.";
    else if(u.pushActive&&Notification.permission==="granted")body="Aktif selama sesi masuk ini. "+(u.pushWake?"Mode kompatibilitas Android aktif. ":"Mode standar. ")+
      B("Uji saat tab ditutup · 20 detik",()=>configure("later"),"primary")+
      B("Uji notifikasi sekarang",()=>configure("test"),"soft")+
      (/Android/.test(navigator.userAgent)?B(u.pushWake?"Kembali ke mode standar":"Gunakan mode kompatibilitas Android",()=>configure("wake"),"soft"):"")+
      B("Sambungkan ulang",()=>configure("repair"),"link")+B("Nonaktifkan di perangkat ini",()=>configure("off"),"link");
    else body="Terima pesanan, pesan dan promo meski aplikasi ditutup, selama sesi masih aktif."+
      B("Aktifkan notifikasi perangkat",()=>configure("on"),"primary");
    if(u.pushStatus){
      body+='<div class="pushReport"><b>Pengiriman terakhir</b><small>'+when(u.pushStatus.at)+'</small><p>'+esc(u.pushStatus.status)+'</p>'+
        B("Periksa status",()=>{hint="";api(undefined,{},"alerts")},"link")+'</div>';
    }
    body+=B("Uji popup aplikasi",()=>banner("Ini contoh popup di aplikasi. Ketuk untuk membuka notifikasi."),"link");
    return '<section class="box pushSettings"><b>Notifikasi perangkat</b>'+body+'<small role="status">'+esc(hint)+'</small></section>';
  }
  const queue=[];
  function close(){
    clearTimeout(timer);popup?.remove();popup=null;
  }
  function next(){close();if(queue.length)renderBanner(queue.shift(),false)}
  function banner(label,invite=false){
    if(invite){
      if(!popup&&!queue.length)renderBanner(label,true);
      return;
    }
    if(popup?.dataset.invite)close();
    queue.push(label);
    if(!popup)queueMicrotask(()=>{if(!popup&&queue.length)next()});
  }
  function focusCall(){
    const answer=$("answer46");
    if(!answer||answer.hidden||!$("panel").open)return false;
    answer.scrollIntoView({block:"center"});
    return true;
  }
  function renderBanner(label,invite){
    const box=popup=document.createElement("aside");
    box.className="pushBanner";
    if(invite)box.dataset.invite="1";
    box.setAttribute("role","status");
    const open=document.createElement("button"),dismiss=document.createElement("button");
    open.type=dismiss.type="button";
    open.innerHTML='<img src="/icon-192.png" alt=""><span><b>PasarKita</b> <small>'+new Date().toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit"})+'</small><br>'+esc(label)+'</span>';
    open.onclick=()=>{queue.length=0;close();if(!focusCall())show("alerts")};
    dismiss.textContent="×";
    dismiss.setAttribute("aria-label","Tutup pemberitahuan");
    dismiss.onclick=next;
    box.append(open,dismiss);
    if(box.showPopover)box.popover="manual";
    ($("panel").open?$("panel"):document.body).append(box);
    box.showPopover?.();
    timer=setTimeout(next,invite?12000:5000);
  }
  function session(){
    if(owner!==id){
      queue.length=0;close();hint="";owner=id;
      if(id!==null&&supported&&Notification.permission==="granted"){
        try{
          if(u.pushActive||localStorage.getItem(opted(id))==="1")configure("on",true);
        }catch{}
      }
    }
    if(id===null)return;
    if(new URLSearchParams(location.search).get("alerts")==="1"){
      history.replaceState(null,"","/?app=1");show("alerts");return;
    }
    if(busy||u.pushActive||!(ios||/Android/.test(navigator.userAgent))||$("panel").open)return;
    try{
      const key="pasar.push.prompt."+id;
      if(sessionStorage.getItem(key))return;
      sessionStorage.setItem(key,"1");
      banner(install?"Ketuk untuk mengatur notifikasi iPhone":"Ketuk untuk mengaktifkan notifikasi ponsel",true);
    }catch{}
  }
  navigator.serviceWorker?.addEventListener("message",e=>{
    if(e.data==="pasar-alerts"&&id!=null){
      if(focusCall())return;
      if(panels.dirty())banner("Ada kabar baru. Ketuk untuk melihat notifikasi.");
      else api(undefined,{},"alerts");
    }
  });
  return {settings,session,banner,fallback};
})();

let installPrompt;
window.addEventListener("beforeinstallprompt",e=>{installPrompt=e});
window.addEventListener("appinstalled",()=>{installPrompt=null});
function installMenu(row){
  if(matchMedia("(display-mode: standalone)").matches||navigator.standalone)return [];
  return [row("download","Pasang PasarKita","Akses langsung dari layar utama",async()=>{
    if(installPrompt){
      const prompt=installPrompt;installPrompt=null;
      await prompt.prompt();
    }else alert("Android · Buka menu Chrome dan pilih Tambahkan ke layar utama atau Instal aplikasi.\n\niPhone · Tekan Bagikan di Safari lalu Tambahkan ke Layar Utama.");
  })];
}
