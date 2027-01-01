const appRelease=(()=>{
  const current=document.querySelector("footer")?.textContent.match(/PasarKita v(\d+\.\d+\.\d+)/)?.[1];
  const format=/^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
  function newer(a,b){
    if(!format.test(a)||!format.test(b))return false;
    const parts=b.split(".").map(Number);
    for(const [i,n] of a.split(".").map(Number).entries())if(n!==parts[i])return n>parts[i];
    return false;
  }
  let latest="",checking=false,last=0,paused=0;
  function read(k){try{return localStorage.getItem("pk.release."+k)}catch{return null}}
  function save(k,v){try{localStorage.setItem("pk.release."+k,v)}catch{}}
  function install(){
    if(!latest||!navigator.onLine){alert("Sambungkan internet untuk memperbarui PasarKita.");return}
    if(!confirm("Muat ulang PasarKita? Pastikan perubahan Anda sudah disimpan."))return;
    const url=new URL(location.href);
    url.searchParams.set("rilis",latest);
    location.replace(url);
  }
  function card(){
    if(!latest)return "";
    return B(I("download")+" Perbarui PasarKita ke v"+latest,install,"primary");
  }
  function offer(){
    if(!latest||document.hidden||document.querySelector("dialog[open]")||Date.now()<paused||Number(read("later."+latest))>Date.now())return;
    const box=document.createElement("dialog");
    box.id="releasePrompt";box.setAttribute("aria-labelledby","releaseTitle");
    box.innerHTML='<div class="releaseMark">'+I("download")+'</div><h2 id="releaseTitle">Pembaruan tersedia</h2><p>PasarKita v'+latest+' sudah tersedia. Anda menggunakan v'+current+'. Simpan perubahan sebelum memuat ulang.</p><button class="primary">Perbarui sekarang</button><button class="link">Nanti</button>';
    box.querySelector(".primary").onclick=install;
    box.querySelector(".link").onclick=()=>box.close();
    box.onclose=()=>{paused=Date.now()+86400000;save("later."+latest,paused);box.remove()};
    document.body.append(box);icons();box.showModal();
  }
  async function check(){
    if(!current||checking||document.hidden||!navigator.onLine||Date.now()-last<30000)return;
    checking=true;last=Date.now();
    try{
      const r=await fetch("/version.json",{cache:"no-store",signal:AbortSignal.timeout(8000)});
      if(!r.ok)return;
      const {version}=await r.json();
      if(typeof version!=="string"||!format.test(version))return;
      if(!newer(version,current)){
        latest="";document.querySelectorAll(".releaseDot").forEach(x=>x.remove());
        document.getElementById("releasePrompt")?.close();return;
      }
      if(latest!==version){paused=0;latest=version}
      document.querySelectorAll('[data-view="alerts"]').forEach(el=>{
        if(!el.querySelector(".releaseDot"))el.insertAdjacentHTML("beforeend",dot());
      });
      offer();
      if(read("notified")!==version&&typeof Notification!=="undefined"&&Notification.permission==="granted"&&navigator.serviceWorker&&u?.pushActive){
        const reg=await navigator.serviceWorker.getRegistration();
        if(reg?.active){
          await reg.showNotification("Pembaruan PasarKita",{body:"Versi "+version+" tersedia. Buka PasarKita untuk memperbarui.",icon:"/icon-192.png",tag:"pasarkita-update"});
          save("notified",version);
        }
      }
    }catch{}finally{checking=false}
  }
  function dot(){return latest?'<span class="releaseDot" aria-label="Pembaruan tersedia"></span>':""}
  window.addEventListener("load",check);
  window.addEventListener("online",()=>{last=0;check()});
  document.addEventListener("visibilitychange",check);
  document.getElementById("panel").addEventListener("close",()=>setTimeout(offer,250));
  setInterval(check,300000);
  return {card,dot,newer};
})();
