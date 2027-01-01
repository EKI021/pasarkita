// Only view identifiers and scroll offsets live in memory. No form data in history.
const panels=(()=>{
  const panel=document.getElementById("panel");
  const trail=[];
  let dirty=false, moving=false, owner, lastFocus;
  const discard=()=>!dirty||confirm("Perubahan belum disimpan. Tinggalkan halaman ini?");
  const mark=()=>{
    if(!history.state?.pasarPanel)history.pushState({pasarPanel:true},"");
  };
  const clear=()=>{trail.length=0;dirty=false};
  function enter(v,k){
    if(owner!==id||v==="home"){clear();owner=id}
    if(v==="home")return true;
    if(!panel.open){
      clear();
      lastFocus=document.activeElement;
      mark();
    }else if(!moving&&trail.length){
      const top=trail.at(-1);
      if(top.v===v&&top.k===k)return true;
      if(!discard())return false;
      top.y=panel.scrollTop;
      if(trail.length>1&&trail.at(-2).v===v&&trail.at(-2).k===k){
        trail.pop();
        dirty=false;
        return true;
      }
    }
    dirty=false;
    if(!moving){
      trail.push({v,k,y:0});
      if(trail.length>40)trail.shift();
    }
    return true;
  }
  function back(){
    if(!discard())return;
    dirty=false;
    if(trail.length<2){panel.close();return}
    trail.pop();
    const prior=trail.at(-1);
    moving=true;
    try{show(prior.v,prior.k);panel.scrollTop=prior.y}
    finally{moving=false}
  }
  function close(){if(discard())panel.close()}
  panel.addEventListener("input",e=>{
    if(e.target.closest("form[data-action]"))dirty=true;
  });
  panel.addEventListener("cancel",e=>{e.preventDefault();back()});
  panel.addEventListener("close",()=>{
    if(panel.open)return;
    clear();
    if(history.state?.pasarPanel)history.back();
    if(lastFocus?.isConnected)lastFocus.focus({preventScroll:true});
  });
  addEventListener("popstate",()=>{
    if(!panel.open)return;
    back();
    if(panel.open)mark();
  });
  addEventListener("beforeunload",e=>{if(dirty){e.preventDefault();e.returnValue=""}});
  return {enter,back,close,clear,saved:()=>{dirty=false},dirty:()=>dirty};
})();

function accountRow(icon,title,desc,dest){
  return B('<span class="menuGlyph">'+I(icon)+'</span><span>'+title+
    '<small>'+desc+'</small></span>'+I("chevron-right"),
    typeof dest==="function"?dest:()=>show(dest),"menuRow");
}
function accountPage(v){
  const row=accountRow,group=(...rows)=>'<div class="menuGroup">'+rows.join("")+'</div>';
  const travel=u.category==="travelDriver",courier=u.category==="courier", seller=isMerchant();
  const avatar=u.avatar?'<img class="accountFace" alt="" src="'+esc(u.avatar)+'">':
    '<span class="accountFace">'+esc(u.name.slice(0,1).toUpperCase())+'</span>';
  const hero='<div class="accountHero">'+avatar+'<div><small>'+(isKitchen()?"PasarFood":seller?"Penjual":courier?"Kurir":travel?"Driver TravelKita":"Pembeli")+
    '</small><strong>'+esc(u.name)+'</strong><small>'+I("mail-check")+' Email terverifikasi</small></div></div>';
  const help=row("headphones","Pusat bantuan","Hubungi tim PasarKita","support");
  const tiles=travel?[["map-pin","Perjalanan","travel"],["settings","Mobil","driverSettings"],["bell","Notifikasi","alerts"]]:courier?[["package","Tugas","orders"],["wallet","Pendapatan","earnings"],["bike","Kurir","driverSettings"]]:
    seller?[["package","Pesanan","orders"],[isKitchen()?"utensils":"boxes",isKitchen()?"Menu":"Produk","seller"],["star","Ulasan","shopReviews"]]:
    [["package","Pesanan","orders"],["heart","Favorit","fav"],["map-pin","Alamat","address"]];
  switch(v){
    case "account":return ["Akun saya",hero+
      "<small>ID akun #"+id+"</small>"+(u.developer?group(row("shield","Dashboard Team IT","Armada, operasional dan verifikasi mitra","developer")):"")+
      (seller||courier||travel?group(row("shield-check","Verifikasi mitra",reviewLabels[u.review||"legacy"],"partner")):"")+
      '<div class="accountTiles">'+tiles.map(([i,l,d])=>go(I(i)+l,d)).join("")+'</div>'+
      (courier?courierSummary():seller&&u.shop?group(row("store",esc(u.shop),"Titik jemput dan pembayaran","dispatch")):"")+
      '<h3>Aktivitas saya</h3>'+group(row("messages-square","Ruang Pasar","Cerita dan diskusi warga","feed"),
      row("users","Teman","Kelola pertemanan","friends"),row("user","Profil saya","Lihat profil publik",()=>show("profile",id)))+
      group(row("settings","Pengaturan akun","Keamanan, suara, dan privasi","settings"),help)+
      B(I("log-out")+" Keluar dari akun",()=>{if(confirm("Keluar dari PasarKita di perangkat ini?"))api("logout",{},"home")},"signOut")];
    case "settings":return ["Pengaturan akun",'<h3>Akun dan data</h3>'+group(
      row("user-round","Profil publik","Ubah nama tampilan dan foto","editProfile"),
      row("shield-check","Keamanan","Kata sandi dan sesi masuk","security"),
      row("lock","Privasi","Atur permintaan pertemanan","privacy"))+
      '<h3>Preferensi</h3>'+group(row("bell","Notifikasi",u.sound===false?"Suara nonaktif":"Suara aktif · Uji dan atur bunyi","alerts"),
      ...installMenu(row),...(travel?[row("settings","Mobil TravelKita","Kendaraan dan nomor telepon","driverSettings")]:courier?[row("bike","Preferensi kurir","Kendaraan dan radius jemput","driverSettings")]:[]))+group(help)];
    case "editProfile":return ["Profil publik",hero+form("editProfile",
      '<p>Nama dan foto ini dapat dilihat pengguna lain. Jangan unggah dokumen identitas.</p>'+
      '<label>Nama tampilan<input required name="name" maxlength="50" value="'+esc(u.name)+'"></label>'+
      '<label>Ganti foto (opsional, maks. 2 MB)<input type="file" accept="image/jpeg,image/png,image/webp" name="img"></label>'+
      (u.avatar?'<label class="accountCheck"><input type="checkbox" name="removeAvatar"> Hapus foto saat ini</label>':""),
      "Simpan profil","settings")];
    case "privacy":return ["Privasi",'<p>Profil publik menampilkan nama, foto, dan toko jika ada. Email masuk tidak ditampilkan di profil.</p>'+
      form("privacy",'<label class="accountCheck"><input type="checkbox" name="invites" '+(u.invites===false?"":"checked")+'> Izinkan permintaan pertemanan baru</label><p>Teman dan permintaan yang sudah ada tetap tersimpan.</p>',"Simpan privasi","settings")];
    case "security":return ["Keamanan",'<div class="accountTip">'+I("shield-check")+'<span>Jangan bagikan OTP atau kata sandi, termasuk kepada petugas PasarKita.</span></div>'+
      group(row("key-round","Atur ulang kata sandi","Kirim tautan ke email terdaftar","forgot"),
      row("monitor","Sesi masuk","Periksa dan akhiri sesi lain",()=>api(undefined,{},"sessions")))+group(help)];
    case "sessions":return ["Sesi masuk",'<h3>'+u.sessionCount+' sesi aktif</h3><p>Termasuk sesi yang Anda gunakan sekarang. Satu perangkat bisa memiliki beberapa sesi.</p>'+
      (u.sessionCount>1?B("Akhiri semua sesi lain",()=>{
        if(confirm("Keluar dari semua sesi lain? Sesi ini tetap aktif."))api("revokeOthers",{},"sessions");
      },"primary"):"<p>Tidak ada sesi lain yang aktif.</p>")+group(row("refresh-cw","Perbarui","Periksa jumlah sesi terbaru",()=>api(undefined,{},"sessions")))];
  }
}
