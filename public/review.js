const reviewLabels={legacy:"Mitra lama",required:"Perlu verifikasi",pending:"Menunggu pemeriksaan",approved:"Disetujui",rejected:"Perlu perbaikan",buyer:"Pembeli",food:"PasarFood",seller:"Penjual",courier:"Kurir"};
function partnerPage(){
  const status=u.review||"legacy";
  let html='<section class="reviewBox"><strong>'+esc(reviewLabels[status])+'</strong><p>'+esc(u.reviewNote||"")+'</p></section>';
  if(status==="pending")return html+"<p>Dokumen sedang diperiksa. Cek kembali dalam tujuh hari.</p>";
  if(status==="approved")return html+"<p>Akses mitra aktif.</p>";
  if(!u.reviewReady)return html+"<p>Pengelola belum mengaktifkan layanan verifikasi.</p>";
  if(isMerchant()&&(!u.bank||!u.shop))return html+"<p>Lengkapi nama toko dan rekening terlebih dahulu.</p>"+go("Lengkapi toko",u.shop?"dispatch":"seller","primary");
  return html+'<form id="partnerForm" autocomplete="off"><label>Nama lengkap sesuai KTP<input required maxlength="100" name="legalName"></label>'+
    '<label>NIK<input required inputmode="numeric" pattern="[0-9]{16}" maxlength="16" name="nik"></label>'+
    '<label>Alamat sesuai KTP<textarea required maxlength="250" name="legalAddress"></textarea></label>'+
    '<label>Foto KTP · JPEG<input required type="file" accept="image/jpeg" name="photo"></label>'+
    (u.bank?'<p>Rekening yang diperiksa<br>'+esc(u.bank)+'</p>':'')+
    '<p>Developer memeriksa identitas dan rekening secara manual. Berkas KTP terenkripsi dihapus dari penyimpanan aktif setelah keputusan atau sekitar tujuh hari. Riwayat keputusan tetap dicatat. Selama pemeriksaan, aktivitas mitra baru dibatasi.</p>'+
    '<label class="reviewCheck"><input type="checkbox" name="consent" required>Saya setuju dengan pemrosesan data untuk verifikasi mitra.</label><button class="primary">Kirim untuk diperiksa</button></form>';
}
function developerPage(){
  return '<form id="devForm" autocomplete="off"><label>Kunci akses developer<input type="password" required name="secret" autocomplete="off"></label>'+
    '<div class="reviewTools"><select name="filter" aria-label="Kategori">'+["pending","","required","approved","rejected","legacy","buyer","seller","food","courier"].map(k=>'<option value="'+k+'">'+(reviewLabels[k]||"Semua akun")+'</option>').join("")+
    '</select><input name="q" placeholder="Nama, toko, #ID" aria-label="Cari akun"></div><button class="primary">Tampilkan dashboard</button></form><section id="devResults" aria-live="polite"></section>';
}
async function partnerSubmit(f){
  const button=f.querySelector("button");
  if(button.disabled)return;
  button.disabled=true;
  try{
    const values=Object.fromEntries(new FormData(f));
    if(values.photo.type!=="image/jpeg"||values.photo.size>10000000)throw Error("Pilih JPEG maksimal 10 MB.");
    const img=await createImageBitmap(values.photo);
    const c=document.createElement("canvas"),ratio=Math.min(1,1500/Math.max(img.width,img.height));
    c.width=img.width*ratio;c.height=img.height*ratio;
    c.getContext("2d").drawImage(img,0,0,c.width,c.height);img.close();
    if(f.isConnected&&$("panel").open)await api("applyPartner",{...values,consent:true,photo:c.toDataURL("image/jpeg",0.82)},"partner");
  }catch(e){if(f.isConnected)$("error").textContent=e.message}
  finally{button.disabled=false}
}
function bindDeveloper(){
  const f=$("devForm"),out=$("devResults");
  let busy=false,page=0;
  const btn=(label,op,i,revision)=>'<button type="button" data-review="'+op+'" data-target="'+i+'" data-revision="'+esc(revision||"")+'">'+label+'</button>';
  async function run(op="list",target,revision){
    if(busy)return;
    busy=true;
    const error=$("error");error.textContent="";
    try{
      const fields=Object.fromEntries(new FormData(f));
      const response=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json","X-Pasar":"1"},
        body:JSON.stringify({...fields,action:"developer",op,target,revision,page,identity:!!$("kycOK")?.checked,bank:!!$("bankOK")?.checked,note:$("reviewReason")?.value})});
      const d=await response.json();
      if(!out.isConnected||!$("panel").open)return;
      if(!response.ok)throw Error(d.error||"Permintaan gagal");
      if(op==="list"){
        const labels=["Pembeli","Penjual","Kurir","PasarFood","Produk","Pesanan"];
        out.innerHTML='<div class="reviewStats">'+[...d.counts,d.products,d.orders].map((n,i)=>'<div>'+labels[i]+'<strong>'+n+'</strong></div>').join("")+'</div><h3>'+d.total+' akun ditemukan</h3>'+
          d.rows.map(x=>'<article class="reviewBox"><strong>#'+x.id+' · '+esc(x.name)+'</strong><p>'+esc(reviewLabels[x.category])+' '+esc(x.shop||"")+'</p>'+
          (x.status==="buyer"?"":esc(reviewLabels[x.status]))+
          (x.status==="pending"?btn("Periksa dokumen","inspect",x.id,x.revision):["legacy","approved"].includes(x.status)?btn("Minta verifikasi ulang","request",x.id,x.revision):"")+'</article>').join("")+
          (page?btn("Sebelumnya","prev"):"")+((page+1)*25<d.total?btn("Selanjutnya","next"):"")+
          '<details><summary>Riwayat akses terbaru</summary>'+d.logs.map(l=>'<p>'+new Date(l.at).toLocaleString("id-ID")+' · #'+l.actor+' → #'+l.subject+' · '+esc(l.event)+'</p>').join("")+'</details>';
      }else if(op==="inspect"){
        const x=d.data;
        out.innerHTML='<article class="reviewBox"><h3>Mitra #'+target+'</h3><img alt="Dokumen KTP privat" src="'+esc(x.photo)+'"><p>'+esc(x.name)+'<br>'+esc(x.nik)+'<br>'+esc(x.address)+'</p>'+
          '<label class="reviewCheck"><input id="kycOK" type="checkbox">Identitas telah saya periksa</label>'+
          (x.bank?'<p>'+esc(x.bank)+'</p><label class="reviewCheck"><input id="bankOK" type="checkbox">Rekening dan pemilik telah saya verifikasi</label>':"")+
          btn("Setujui mitra","approve",target,revision)+'<label>Alasan penolakan tanpa data pribadi<textarea id="reviewReason" maxlength="180"></textarea></label>'+btn("Tolak pengajuan","reject",target,revision)+btn("Kembali ke daftar","list")+'</article>';
      }else{
        out.textContent="Keputusan tersimpan.";busy=false;return run();
      }
      out.scrollIntoView({block:"start"});
    }catch(e){error.textContent=e.message;error.scrollIntoView()}
    finally{busy=false}
  }
  f.onsubmit=e=>{e.preventDefault();page=0;run()};
  out.onclick=e=>{
    const a=e.target.closest("[data-review]")?.dataset;
    if(!a||busy)return;
    if(["prev","next"].includes(a.review)){page+=a.review==="next"?1:-1;return run()}
    if(["request","approve","reject"].includes(a.review)&&!confirm("Simpan keputusan untuk mitra #"+a.target+"?"))return;
    run(a.review,Number(a.target),a.revision);
  };
}
function clearReview(){
  if($("devForm")||$("partnerForm"))$("panel").replaceChildren();
}
document.getElementById("panel").addEventListener("close",()=>{if(!$("panel").open)clearReview()});
window.addEventListener("pagehide",clearReview);
