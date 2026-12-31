async function chatRequest(body){
  const r=await fetch("/api",{method:"POST",headers:{"X-Pasar":"1","Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  const d=await r.json();
  if(!r.ok)throw Error(d.error||"Koneksi chat terputus");
  return d;
}
function pushControls(){
  if(!providers.pushKey||!("PushManager" in window)||!("serviceWorker" in navigator))return "";
  return '<details class="deliveryCard"><summary>Notifikasi perangkat</summary><small>Terima pemberitahuan pribadi tanpa isi pesan di layar kunci.</small>'+
    B("Aktifkan",()=>togglePush(true),"link")+B("Matikan",()=>togglePush(false),"link")+"</details>";
}
async function togglePush(on){
  try{
    if(on&&await Notification.requestPermission()!=="granted")throw Error("Izinkan notifikasi pada perangkat ini.");
    await navigator.serviceWorker.register("/push.js");
    const reg=await navigator.serviceWorker.ready;
    let sub=await reg.pushManager.getSubscription();
    if(on&&!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:providers.pushKey});
    await chatRequest({action:"subscribe",sub,off:!on});
    if(!on&&sub)await sub.unsubscribe();
    alert(on?"Notifikasi perangkat aktif.":"Notifikasi perangkat dimatikan.");
  }catch(e){alert(e.message)}
}
function roomView(k){
  const blocked=network.blocked?.includes(k);
  const block=B(blocked?"Buka blokir":"Blokir",()=>{
    if(blocked||confirm("Blokir pesan pribadi dan permintaan pertemanan akun ini?"))api("social",{op:blocked?"unblock":"block",peer:k},"dm",k);
  },"link");
  return '<div class="roomNav">'+go("Kotak pesan","inbox","link")+reportButton("user",k)+block+'</div>'+
    (blocked?"Pesan pribadi diblokir.":'<section id="room46" data-peer="'+k+'"><small id="presence46">Memuat percakapan…</small>'+
    '<div id="messages" role="log"></div><div id="tools46">'+
    '<button id="photo46" type="button">Foto</button><input id="file46" hidden type="file" accept="image/jpeg,image/png,image/webp">'+
    '<button type="button" id="voice46">Rekam suara</button><button type="button" id="call46">Telepon</button></div>'+
    '<div id="answer46" hidden>Panggilan masuk <button type="button" id="yes46">Terima</button> <button type="button" id="no46">Tolak</button></div>'+
    '<audio id="remote46" autoplay hidden></audio><small id="info46" role="status"></small>'+
    '<div class="compose46"><input aria-label="Pesan pribadi" maxlength="500" placeholder="Tulis pesan…" id="text46"><button type="button" class="primary" id="send46">Kirim</button></div>'+
    shareTools(true,k)+'</section>');
}
let closeRoom=()=>{};
function bindRoom(){
  closeRoom();
  const box=$("room46");
  if(!box)return;
  const peer=Number(box.dataset.peer),owner=id,log=$("messages"),input=$("text46"),info=$("info46"),presence=$("presence46");
  const voice=$("voice46"),call=$("call46"),answer=$("answer46"),audio=$("remote46");
  let closed=false,rec,stream,pc,offer,timer,seen,typed=0,busy=false,signaled=false,ringTimer,recordTimer,version="";
  const active=()=>!closed&&box.isConnected&&$("panel").open&&owner===id;
  const req=(op,extra={})=>chatRequest({action:"room",peer,op,...extra});
  function release(){
    clearTimeout(recordTimer);clearTimeout(ringTimer);
    if(rec?.state==="recording")rec.stop();
    stream?.getTracks().forEach(t=>t.stop());stream=null;
    pc?.close();pc=null;audio.srcObject=null;audio.hidden=true;
    voice.textContent="Rekam suara";call.textContent="Telepon";answer.hidden=true;offer=null;signaled=false;
  }
  function end(){
    if(pc||offer)req("end").catch(()=>{});
    release();info.textContent="Panggilan berakhir.";
  }
  closeRoom=()=>{closed=true;clearTimeout(timer);end()};
  function renderList(list){
    const next=JSON.stringify(list.map(m=>[m.mid,m.time,m.seen]));
    if(next===version)return;
    const bottom=!version||log.scrollHeight-log.scrollTop-log.clientHeight<55;
    version=next;
    const previous=new Map([...log.querySelectorAll("[data-file]")].map(n=>[n.dataset.file,n]));
    log.innerHTML=list.map(m=>'<div class="bubble '+(m.from===owner?"mine":"")+'">'+
      (m.file?'<button type="button" data-file="'+esc(m.file)+'">Buka '+esc(m.text)+'</button>':messageBody(m.text))+
      '<br><small>'+when(m.time)+(m.from===owner?(m.seen?" · ✓✓ Dibaca":" · ✓ Terkirim"):"")+'</small></div>').join("")||"<p>Mulai percakapan.</p>";
    for(const btn of log.querySelectorAll("[data-file]")){
      const file=btn.dataset.file,old=previous.get(file);
      if(old&&old.tagName!=="BUTTON"){btn.replaceWith(old);continue}
      btn.onclick=async()=>{
        try{
          const {src}=await req("file",{file});
          const node=document.createElement(src.startsWith("data:image/")?"img":"audio");
          node.controls=true;node.alt="Foto pribadi";node.dataset.file=file;node.src=src;btn.replaceWith(node);
        }catch(e){info.textContent=e.message}
      };
    }
    if(bottom)log.scrollTop=log.scrollHeight;
  }
  async function poll(){
    if(!active()||busy)return;
    busy=true;clearTimeout(timer);
    try{
      if(document.hidden)return;
      const d=await req("pulse",{typing:!!input.value&&Date.now()-typed<4000,seen});
      if(!active()||document.hidden)return;
      if(d.list.length===250){
        const prior=network.messages.filter(m=>m.from===peer||m.to===peer);
        const first=prior.findIndex(m=>m.mid&&m.mid===d.list[0].mid);
        if(first>0)d.list=prior.slice(0,first).concat(d.list);
      }
      renderList(d.list);
      if(document.hasFocus()&&log.scrollHeight-log.scrollTop-log.clientHeight<60)seen=d.list.filter(m=>m.to===owner).at(-1)?.mid;
      presence.textContent=d.typing?"Sedang mengetik…":d.online?"Sedang membuka chat ini":d.last?"Terakhir di chat ini · "+when(d.last):"Pesan pribadi";
      if(pc&&signaled&&!d.calling){release();info.textContent="Panggilan berakhir."}
      if(!pc){
        if(d.signal?.type==="offer"&&!offer&&u.sound!==false)chime();
        offer=d.signal?.type==="offer"?d.signal:null;answer.hidden=!offer;
      }else if(d.signal?.type==="answer"&&pc.signalingState==="have-local-offer")await pc.setRemoteDescription(d.signal);
    }catch(e){presence.textContent=e.message;if(pc)end()}
    finally{busy=false;if(active())timer=setTimeout(poll,2500)}
  }
  async function send(data){
    if(!active())return;
    const result=await chatRequest({action:"social",op:"message",peer,...data});
    if(!active()||result.id!==owner)return;
    network.messages=result.community.messages;
    renderList(network.messages.filter(m=>m.from===peer||m.to===peer));
    info.textContent="Pesan terkirim.";poll();
  }
  input.oninput=()=>typed=Date.now();
  const submit=$("send46");
  submit.onclick=async()=>{
    const text=input.value;
    if(!text.trim()||submit.disabled)return;
    submit.disabled=true;
    try{await send({text});if(input.value===text)input.value=""}catch(e){info.textContent=e.message}
    finally{submit.disabled=false}
  };
  input.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing)submit.click()};
  function fileSend(blob){
    if(!active())return;
    if(!blob||blob.size>700000){info.textContent="Lampiran maksimal 700 KB.";return}
    const reader=new FileReader();
    reader.onload=()=>send({file:reader.result}).catch(e=>info.textContent=e.message);
    reader.readAsDataURL(blob);
  }
  const file=$("file46");
  $("photo46").onclick=()=>file.click();
  file.onchange=async()=>{
    const f=file.files[0];file.value="";
    if(!f)return;
    if(f.size>8000000||!/^image\/(jpeg|png|webp)$/.test(f.type)){info.textContent="Pilih JPG, PNG atau WebP hingga 8 MB.";return}
    try{fileSend(await shrink(f,1080))}catch{info.textContent="Foto gagal dibaca."}
  };
  async function mic(){
    if(!navigator.mediaDevices?.getUserMedia)throw Error("Mikrofon membutuhkan HTTPS dan izin perangkat.");
    const result=await navigator.mediaDevices.getUserMedia({audio:true});
    if(!active()||stream||document.hidden){result.getTracks().forEach(t=>t.stop());return false}
    stream=result;return true;
  }
  voice.onclick=async()=>{
    if(rec?.state==="recording"){rec.stop();return}
    if(pc||!window.MediaRecorder){info.textContent="Perekam tidak tersedia.";return}
    try{
      const mimeType=["audio/webm","audio/mp4"].find(t=>MediaRecorder.isTypeSupported(t));
      if(!mimeType)throw Error("Format audio tidak didukung.");
      if(!await mic())return;
      const chunks=[];rec=new MediaRecorder(stream,{mimeType,audioBitsPerSecond:48000});
      rec.ondataavailable=e=>chunks.push(e.data);
      rec.onstop=()=>{
        release();
        if(active()&&!document.hidden&&confirm("Kirim rekaman suara ini?"))fileSend(new Blob(chunks,{type:mimeType}));
      };
      rec.start();voice.textContent="Berhenti";info.textContent="Merekam hingga 30 detik…";
      recordTimer=setTimeout(()=>{if(rec.state==="recording")rec.stop()},30000);
    }catch(e){release();info.textContent=e.message}
  };
  async function dial(incoming){
    if(stream||!confirm("Panggilan langsung dapat memperlihatkan alamat IP ke lawan bicara. Tetap di chat ini selama panggilan. Lanjutkan?"))return;
    try{
      const {iceServers}=await req("ice");
      if(!active()||!await mic())return;
      const c=pc=new RTCPeerConnection({iceServers});
      call.textContent="Tutup";answer.hidden=true;info.textContent="Menghubungkan…";
      c.ontrack=e=>{audio.srcObject=e.streams[0];audio.play().catch(()=>{audio.hidden=false;audio.controls=true})};
      c.onconnectionstatechange=()=>{
        if(c!==pc)return;
        if(c.connectionState==="connected"){clearTimeout(ringTimer);info.textContent="Panggilan tersambung."}
        if(c.connectionState==="failed")end();
      };
      stream.getTracks().forEach(t=>c.addTrack(t,stream));
      if(incoming)await c.setRemoteDescription(incoming);
      await c.setLocalDescription(incoming?await c.createAnswer():await c.createOffer());
      await new Promise(done=>{c.onicegatheringstatechange=()=>{if(c.iceGatheringState==="complete")done()};setTimeout(done,3500)});
      if(c!==pc)return;
      if(!c.localDescription.sdp.includes("a=candidate:"))throw Error("Jaringan belum mendukung panggilan. Coba jaringan lain atau kirim pesan suara.");
      await req("signal",c.localDescription.toJSON());
      if(c!==pc)return;
      signaled=true;
      if(c.connectionState!=="connected")ringTimer=setTimeout(()=>{if(c===pc){end();info.textContent="Panggilan tidak tersambung. Coba pesan suara."}},40000);
    }catch(e){end();info.textContent=e.message}
  }
  call.onclick=()=>pc?end():dial(null);
  $("yes46").onclick=()=>dial(offer);$("no46").onclick=end;
  poll();
}
document.getElementById("panel").addEventListener("close",()=>{if(!document.getElementById("panel").open)closeRoom()});
window.addEventListener("pagehide",()=>closeRoom());
