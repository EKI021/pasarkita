// Kalimat dibentuk dari data yang sudah boleh dilihat akun ini.
function announcement(n,d){
  if(n.view==="travel")return {text:n.label+". Buka TravelKita untuk melihat perjalanan."};
  const store=name=>/^toko\s/i.test(name)?name:"Toko "+name;
  if(n.view==="detail"){
    const p=d.products[n.ref];
    if(!p?.off||p.deleted||!n.label.includes(" · Diskon "+p.off+"% untuk "))return;
    return {text:store(p.shop)+" lagi ada diskon "+p.off+" persen untuk "+p.name+". Ayo berburu diskon, jangan sampai kehabisan!",repeat:2};
  }
  if(n.view==="orders")return {text:n.label.split(" · #PK")[0]+". Cek tugas di PasarKita."};
  if(n.view==="dm"||n.view==="support")return {text:"PasarKita. "+n.label+"."};
  const o=d.orders.find(x=>x.id===n.ref);
  if(n.view==="orderChat")return {text:"Ada pesan baru untuk pesanan "+n.ref+"."};
  if(!o)return {text:"Ada pembaruan pesanan di PasarKita."};
  if(n.label.startsWith("Pesanan baru ")){
    if(o.cancel||o.times.length>1)return;
    const buyer=d.community.people[o.buyer]?.name||"Pembeli";
    const items=o.items.slice(0,2).map(i=>i.qty+" "+i.name).join(" dan ")+
      (o.items.length>2?" serta "+(o.items.length-2)+" produk lainnya":"");
    const next=o.method==="COD"?"Pesanan bayar di tempat. Segera proses.":"Periksa pembayaran sebelum memproses pesanan.";
    return {text:buyer+" ingin memesan "+items+". "+next};
  }
  const status=n.label.split(/ · #PK| #PK/)[0];
  const phrases={
    "Pesanan dibuat":"Pesanan berhasil dibuat",
    "Bukti pembayaran masuk":"Bukti pembayaran sudah masuk. Silakan periksa",
    "Pembayaran diterima":"Pembayaran Anda sudah diterima",
    "Pembayaran ditolak":"Pembayaran ditolak. Silakan periksa kembali",
    "Pesanan sedang disiapkan":o.food?"Toko sedang menyiapkan makanan Anda":"Toko sedang mengemas pesanan Anda",
    "Siap dijemput · Mencari kurir":"Pesanan siap dijemput. Toko sedang mencari kurir",
    "Kurir menerima tugas":"Kurir sudah menerima tugas pengiriman",
    "Kurir tiba di toko":"Kurir sudah tiba di toko",
    "Diambil kurir":"Pesanan sudah diambil kurir",
    "Sedang diantar":"Pesanan sedang diantar ke tujuan",
    "Kurir tiba di tujuan":"Kurir sudah tiba di alamat tujuan",
    "Kurir menyerahkan pesanan":o.buyer===d.id?"Kurir sudah menyerahkan pesanan. Silakan konfirmasi jika sudah diterima":"Kurir sudah menyerahkan pesanan",
    "Pesanan diterima":"Pembeli sudah mengonfirmasi penerimaan pesanan"
  };
  return {text:"Pesanan "+o.id+". "+(phrases[status]||status)+"."};
}

const pasarVoice=(()=>{
  const synth=window.speechSynthesis;
  const queue=[];
  let current,timer,waiting=false;
  function stop(){
    queue.length=0;waiting=false;
    clearTimeout(timer);
    if(current){
      current=null;
      synth?.cancel();
    }
  }
  function play(){
    if(current||waiting||!queue.length)return;
    const {text,tone}=queue.shift();
    if(tone)chime();
    if(!synth||!window.SpeechSynthesisUtterance){
      waiting=true;
      const hint=document.getElementById("voiceHint");
      if(hint)hint.textContent="Browser ini hanya mendukung nada notifikasi.";
      timer=setTimeout(()=>{waiting=false;play()},900);
      return;
    }
    const line=new window.SpeechSynthesisUtterance(text);
    current=line;
    line.lang="id-ID";
    const voices=synth.getVoices().filter(v=>/^id(-|_|$)/i.test(v.lang));
    const voice=voices.find(v=>v.localService)||voices[0];
    if(voice)line.voice=voice;
    line.rate=.98;
    function finish(failed){
      if(current!==line)return;
      clearTimeout(timer);
      if(failed){
        const hint=document.getElementById("voiceHint");
        if(hint)hint.textContent="Suara belum tersedia. Aktifkan suara Bahasa Indonesia di perangkat, lalu uji kembali.";
      }
      timer=setTimeout(()=>{current=null;play()},550);
    }
    line.onend=()=>finish(false);
    line.onerror=()=>finish(true);
    timer=setTimeout(()=>{synth.cancel();finish(true)},45000);
    try{synth.speak(line)}catch{finish(true)}
  }
  function add(message){
    if(!message)return;
    for(let i=0;i<(message.repeat||1);i++)queue.push({text:message.text,tone:true});
    play();
  }
  return {stop,add};
})();
