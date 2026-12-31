const mobilePush=(()=>{
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
  const install=ios&&!navigator.standalone&&!matchMedia("(display-mode: standalone)").matches;
  const supported=window.isSecureContext&&"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;
  let busy=false, hint="", owner, popup, timer;
  async function request(op,sub){
    const r=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json","X-Pasar":"1"},
      body:JSON.stringify({action:"mobilePush",op,sub})});
    const d=await r.json();
    if(!r.ok)throw Error(d.error||"Silakan masuk kembali.");
    return d;
  }
  async function configure(op){
    if(busy)return;
    const account=id;
    busy=true;
    hint="Memproses…";
    try{
      if(op==="on"){
        if(await Notification.requestPermission()!=="granted"){
          hint="Izin belum diberikan. Periksa pengaturan notifikasi perangkat.";
          return;
        }
        await navigator.serviceWorker.register("/push.js");
        const reg=await navigator.serviceWorker.ready;
        const {key}=await request("key");
        const bytes=Uint8Array.from(atob(key.replace(/-/g,"+").replace(/_/g,"/")+"="),x=>x.charCodeAt(0));
        let sub=await reg.pushManager.getSubscription();
        if(sub&&!bytes.every((v,i)=>new Uint8Array(sub.options.applicationServerKey)[i]===v)){
          await sub.unsubscribe();sub=null;
        }
        sub??=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
        if(id!==account)return;
        await request("on",sub.toJSON());
        hint="Aktif. Ketuk Uji notifikasi untuk memeriksa ponsel.";
      }else if(op==="off"){
        await request("off");
        const reg=await navigator.serviceWorker.getRegistration();
        await (await reg?.pushManager.getSubscription())?.unsubscribe();
        hint="Notifikasi perangkat dimatikan.";
      }else{
        await request("test");
        hint="Diterima layanan push. Periksa pusat notifikasi ponsel.";
      }
    }catch(e){
      hint=e.name==="Error"?e.message:"Belum berhasil. Periksa koneksi dan izin notifikasi, lalu coba lagi.";
    }finally{
      busy=false;
      if(id===account){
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
    else if(u.pushActive&&Notification.permission==="granted")body="Aktif selama sesi masuk ini."+
      B("Uji notifikasi",()=>configure("test"),"primary")+B("Nonaktifkan di perangkat ini",()=>configure("off"),"link");
    else body="Terima pesanan, pesan dan promo meski aplikasi ditutup, selama sesi masih aktif."+
      B("Aktifkan notifikasi perangkat",()=>configure("on"),"primary");
    return '<section class="box pushSettings"><b>Notifikasi perangkat</b>'+body+'<small role="status">'+esc(hint)+'</small></section>';
  }
  function close(){clearTimeout(timer);popup?.remove();popup=null}
  function banner(label,invite=false){
    close();
    const box=popup=document.createElement("aside");
    box.className="pushBanner";
    box.setAttribute("role","status");
    const open=document.createElement("button"),dismiss=document.createElement("button");
    open.type=dismiss.type="button";
    open.innerHTML='<b>PasarKita</b><span>'+esc(label)+'</span>';
    open.onclick=()=>{close();show("alerts")};
    dismiss.textContent="×";
    dismiss.setAttribute("aria-label","Tutup pemberitahuan");
    dismiss.onclick=close;
    box.append(open,dismiss);
    if(box.showPopover)box.popover="manual";
    ($("panel").open?$("panel"):document.body).append(box);
    box.showPopover?.();
    timer=setTimeout(close,invite?12000:6000);
  }
  function session(){
    if(owner!==id){close();hint="";owner=id}
    if(id===null)return;
    if(new URLSearchParams(location.search).get("alerts")==="1"){
      history.replaceState(null,"","/?app=1");show("alerts");return;
    }
    if(u.pushActive||!(ios||/Android/.test(navigator.userAgent))||$("panel").open)return;
    try{
      const key="pasar.push.prompt."+id;
      if(sessionStorage.getItem(key))return;
      sessionStorage.setItem(key,"1");
      banner(install?"Ketuk untuk mengatur notifikasi iPhone":"Ketuk untuk mengaktifkan notifikasi ponsel",true);
    }catch{}
  }
  navigator.serviceWorker?.addEventListener("message",e=>{
    if(e.data==="pasar-alerts"&&id!=null){
      if(panels.dirty())banner("Ada kabar baru. Ketuk untuk melihat notifikasi.");
      else api(undefined,{},"alerts");
    }
  });
  return {settings,session,banner};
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
