const reviewLabels={legacy:"Mitra lama",required:"Perlu verifikasi",pending:"Menunggu pemeriksaan",approved:"Disetujui",rejected:"Perlu perbaikan",buyer:"Pembeli",food:"PasarFood",seller:"Penjual",courier:"Kurir",travelDriver:"Driver TravelKita"};
function verificationGate(){
  return u.review&&u.review!=="approved"?B(u.review==="pending"?"Cek status verifikasi":"Verifikasi mitra",()=>api(undefined,{},"partner"),"primary"):"";
}
function partnerPage(){
  const status=u.review||"legacy";
  let html='<section class="reviewBox"><strong>'+esc(reviewLabels[status])+'</strong><p>'+esc(u.reviewNote||"")+'</p></section>';
  if(status==="pending")return html+"<p>Dokumen tersimpan dan sedang diperiksa. Menu dan produk bisa diterbitkan setelah disetujui.</p>"+B("Perbarui status",()=>api(undefined,{},"partner"),"primary");
  if(status==="approved"&&(!["courier","travelDriver"].includes(u.category)||u.bankVerified))return html+"<p>Akses mitra aktif.</p>"+(isKitchen()?go("Tambah menu","newDish","primary"):"");
  if(!u.reviewReady)return html+"<p>Pengelola belum mengaktifkan layanan verifikasi.</p>";
  if(isMerchant()&&(!u.bank||!u.shop))return html+"<p>Lengkapi nama toko dan rekening terlebih dahulu.</p>"+go("Lengkapi toko",u.shop?"dispatch":"seller","primary");
  return html+'<form id="partnerForm" autocomplete="off"><label>Nama lengkap sesuai KTP<input required maxlength="100" name="legalName"></label>'+
    '<label>NIK<input required inputmode="numeric" pattern="[0-9]{16}" maxlength="16" name="nik"></label>'+
    '<label>Alamat sesuai KTP<textarea required maxlength="250" name="legalAddress"></textarea></label>'+
    '<label>Foto KTP · JPEG<input required type="file" accept="image/jpeg" name="photo"></label>'+
    (["courier","travelDriver"].includes(u.category)?'<label>Bank pribadi<select name="channel">'+["BCA","BRI","BNI","MANDIRI","BSI","CIMB","PERMATA"].map(k=>'<option value="ID_'+k+'">'+k+'</option>').join("")+'</select></label><label>Nomor rekening<input required name="account" inputmode="numeric" pattern="[0-9]{5,24}"></label><label>Nama pemilik sesuai KTP<input required name="holder" maxlength="70"></label>':"")+
    (u.bank&&!["courier","travelDriver"].includes(u.category)?'<p>Rekening yang diperiksa<br>'+esc(u.bank)+'</p>':'')+
    '<p>Developer memeriksa identitas dan rekening secara manual. Berkas KTP terenkripsi dihapus dari penyimpanan aktif setelah keputusan atau sekitar tujuh hari. Riwayat keputusan tetap dicatat. Selama pemeriksaan, aktivitas mitra baru dibatasi.</p>'+
    '<label class="reviewCheck"><input type="checkbox" name="consent" required>Saya setuju dengan pemrosesan data untuk verifikasi mitra.</label><button class="primary">Kirim untuk diperiksa</button></form>';
}
function developerPage(){
  return '<form id="devForm" autocomplete="off"><details open><summary>Keamanan akses</summary><div class="devKeys"><label>Kunci akses developer<input type="password" required name="secret" autocomplete="off"></label>'+
    '<label>Kode Authenticator · berlaku untuk sesi 5 menit<input type="password" inputmode="numeric" name="code" maxlength="6" autocomplete="one-time-code"></label></div></details>'+
    '<div class="reviewTools"><select name="filter" aria-label="Kategori">'+["pending","","required","approved","rejected","legacy","buyer","seller","food","courier","travelDriver"].map(k=>'<option value="'+k+'">'+(reviewLabels[k]||"Semua akun")+'</option>').join("")+
    '</select><input name="q" placeholder="Nama, toko, #ID" aria-label="Cari akun"></div><button class="primary">Tampilkan dashboard</button></form><section id="devResults" aria-live="polite"></section>';
}
async function partnerSubmit(f){
  const button=f.querySelector("button");
  if(button.disabled)return;
  button.disabled=true;button.textContent="Menyiapkan foto…";
  try{
    const values=Object.fromEntries(new FormData(f));
    if(values.photo.type!=="image/jpeg"||values.photo.size>10000000)throw Error("Pilih JPEG maksimal 10 MB.");
    const img=await createImageBitmap(values.photo);
    const c=document.createElement("canvas"),ratio=Math.min(1,1500/Math.max(img.width,img.height));
    c.width=img.width*ratio;c.height=img.height*ratio;
    c.getContext("2d").drawImage(img,0,0,c.width,c.height);img.close();
    let photo;
    for(const quality of [.86,.79,.72,.65]){
      photo=c.toDataURL("image/jpeg",quality);
      if(photo.length<1092000)break;
    }
    if(photo.length>=1092000)throw Error("Foto masih terlalu besar. Ambil ulang dengan latar polos dan pastikan tulisan jelas.");
    button.textContent="Mengirim pengajuan…";
    if(f.isConnected&&$("panel").open)await api("applyPartner",{...values,consent:true,photo},"partner");
  }catch(e){if(f.isConnected)$("error").textContent=e.message}
  finally{button.disabled=false;button.textContent="Kirim untuk diperiksa"}
}
function bindDeveloper(){
  const f=$("devForm"),out=$("devResults");
  f.after($("error"));
  let busy=false,page=0,contentPage=0;
  const btn=(label,op,i,revision)=>'<button type="button" data-review="'+op+'" data-target="'+i+'" data-revision="'+esc(revision||"")+'">'+label+'</button>';
  async function run(op="list",target,revision){
    if(busy)return;
    busy=true;
    const error=$("error");error.textContent="";
    try{
      const fields=Object.fromEntries(new FormData(f));
      const response=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json","X-Pasar":"1"},
        body:JSON.stringify({...fields,rates:op==="travelRates"?readRates(Number(revision)):undefined,action:"developer",op,target,revision,page,contentPage,kind:revision,fee:Number(revision),identity:!!$("kycOK")?.checked,bank:!!$("bankOK")?.checked,note:$("reviewReason")?.value})});
      const d=await response.json();
      if(!out.isConnected||!$("panel").open)return;
      if(!response.ok)throw Error(d.error||"Permintaan gagal");
      f.querySelector("details").open=false;
      f.elements.code.value="";
      f.querySelector("button").textContent="Perbarui";
      if(op==="checkpoint"){prompt("Simpan bookmark pemulihan secara privat",d.bookmark);return}
      if(op==="list"){
        const labels=["Pembeli","Penjual","Kurir","PasarFood","Driver TravelKita","Produk","Pesanan"];
        out.innerHTML=teamShell()+'<section data-pane="ops"><div class="reviewStats">'+[...d.counts,d.products,d.orders].map((n,i)=>'<div>'+labels[i]+'<strong>'+n+'</strong></div>').join("")+'</div>'+opsView(d,btn,contentPage)+'</section><section data-pane="rates">'+travelRatePanel(d.travelRates,btn)+'</section><section data-pane="users"><h3>'+d.total+' akun ditemukan</h3><div class="devAccounts">'+
          d.rows.map(x=>'<article class="reviewBox"><strong>#'+x.id+' · '+esc(x.name)+'</strong><p>'+esc(reviewLabels[x.category])+' '+esc(x.shop||"")+'</p>'+
          (x.id===id?"":'<details><summary>Akses · '+esc(x.access)+'</summary>'+(x.access==="Aktif"?btn("Tangguhkan 24 jam","suspend",x.id)+btn("Blokir","ban",x.id):btn("Pulihkan","restore",x.id))+'</details>')+
          (x.status==="buyer"?"":esc(reviewLabels[x.status]))+
          (x.status==="pending"?btn("Periksa dokumen","inspect",x.id,x.revision):["legacy","approved"].includes(x.status)?btn("Minta verifikasi ulang","request",x.id,x.revision):"")+'</article>').join("")+
          '</div>'+(page?btn("Sebelumnya","prev"):"")+((page+1)*25<d.total?btn("Selanjutnya","next"):"")+
          '<details><summary>Riwayat akses terbaru</summary>'+d.logs.map(l=>'<p>'+new Date(l.at).toLocaleString("id-ID")+' · #'+l.actor+' → #'+l.subject+' · '+esc(l.event)+'</p>').join("")+'</details></section>';
        bindTeam(out,f,d.fleet,f.dataset.tab||'fleet');
      }else if(op==="inspect"){
        const x=d.data;
        out.innerHTML='<article class="reviewBox"><h3>Mitra #'+target+'</h3><img alt="Dokumen KTP privat" src="'+esc(x.photo)+'"><p>'+esc(x.name)+'<br>'+esc(x.nik)+'<br>'+esc(x.address)+'</p>'+
          '<label class="reviewCheck"><input id="kycOK" type="checkbox">Identitas telah saya periksa</label>'+
          (x.bank?'<p>'+esc(x.bank)+'</p><label class="reviewCheck"><input id="bankOK" type="checkbox">Rekening dan pemilik telah saya verifikasi</label>':"")+
          btn("Setujui mitra","approve",target,revision)+'<label>Alasan penolakan tanpa data pribadi<textarea id="reviewReason" maxlength="180"></textarea></label>'+btn("Tolak pengajuan","reject",target,revision)+btn("Kembali ke daftar","list")+'</article>';
      }else{
        out.textContent="Keputusan tersimpan.";busy=false;return run();
      }
      $("panel").scrollTop=0;
    }catch(e){f.querySelector("details").open=true;error.textContent=e.message;$("panel").scrollTop=0}
    finally{busy=false}
  }
  f.querySelector(".reviewTools").oninput=()=>{f.dataset.filtered="1"};
  f.onsubmit=e=>{e.preventDefault();page=0;if(f.dataset.filtered)f.dataset.tab="users";delete f.dataset.filtered;run()};
  out.onclick=e=>{
    const a=e.target.closest("[data-review]")?.dataset;
    if(!a||busy)return;
    if(["prev","next"].includes(a.review)){page+=a.review==="next"?1:-1;return run()}
    if(["older","newer"].includes(a.review)){contentPage+=a.review==="newer"?1:-1;return run().then(()=>{if($("modList")){$("modList").open=true;$("modList").scrollIntoView()}})}
    if(["ban","restore","suspend","fund","hide","release","resolve","request","approve","reject"].includes(a.review)&&!confirm(a.textContent+" · #"+a.target+"?"))return;
    if(a.review==="travelRates"&&!confirm("Simpan tarif TravelKita? Perjalanan yang sudah dipesan tetap memakai tarif sebelumnya."))return;
    run(a.review,Number(a.target),a.revision);
  };
}
function clearReview(){
  if($("devForm")||$("partnerForm"))$("panel").replaceChildren();
}
document.getElementById("panel").addEventListener("close",()=>{if(!$("panel").open)clearReview()});
window.addEventListener("pagehide",clearReview);
