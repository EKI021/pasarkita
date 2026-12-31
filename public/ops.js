function reportButton(kind,target){
  return id==null?"":B(I("flag")+" Laporkan",async()=>{
    const reason=prompt("Apa yang perlu ditinjau? Jangan sertakan data pribadi.");
    if(reason?.trim()){
      const r=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json","X-Pasar":"1"},body:JSON.stringify({action:"report",kind,target,reason})}).catch(()=>null);
      alert(r?.ok?"Laporan diterima.":"Belum terkirim. Periksa sesi atau coba lagi nanti.");
    }
  },"link");
}
function walletView(){
  const w=u.wallet;
  if(!w)return "";
  return '<article class="reviewBox"><b>Saldo siap ditarik</b><h2>'+rp(w.amount)+'</h2><p>Hanya ongkir non-COD yang sudah disetor ke PasarKita. Minimal Rp10.000.</p>'+
    (!u.bankVerified||u.review!=="approved"?go("Verifikasi rekening","partner","primary"):
    '<p>'+esc(u.bank.split(" | ")[0])+' · ••••'+esc(u.bank.split(" | ")[1].slice(-4))+'</p>'+
    (!w.ready?"Transfer bank belum diaktifkan.":w.amount<10000?"Saldo belum mencapai minimum.":B("Tarik ke rekening",()=>{if(confirm("Transfer seluruh saldo "+rp(w.amount)+" ke rekening terverifikasi?"))api("withdraw",{amount:w.amount},"earnings")},"primary")))+
    w.history.map(p=>'<hr><strong>'+rp(p.amount)+' · '+esc(p.status)+'</strong><p>'+when(p.time)+'<br>'+esc(p.ref)+'</p>'+
      (p.status!=="PENDING"?"":p.provider?B("Periksa status",()=>api("refreshTransfer",{ref:p.ref},"earnings")):"Hubungi bantuan untuk pemeriksaan. Dana tetap terkunci.")).join("")+'</article>';
}
function opsView(d,btn,page){
  const peak=Math.max(1,...d.growth.map(g=>g.n));
  return '<div class="devOverview"><div><section class="devSales">Penjualan selesai<strong>'+rp(d.sales)+'</strong><p>'+d.completed+' transaksi selesai · Ongkir '+rp(d.fees)+'</p><small>Nilai barang di luar ongkir. '+(d.synced===true?"D1 tersinkron.":d.synced===false?"Sinkronisasi D1 gagal.":"D1 belum terhubung.")+'</small></section>'+
    '<section class="devGrowth"><h3>Akun baru · 14 hari WIB</h3><div class="growth">'+d.growth.map(g=>'<div title="'+g.day+'"><small>'+g.n+'</small><meter max="'+peak+'" value="'+g.n+'"></meter><small>'+g.day.slice(-2)+'</small></div>').join("")+'</div></section></div><div class="devOps"><h3>Operasional</h3>'+
    '<details><summary>Transaksi terbaru</summary>'+d.transactions.map(x=>'<p>#'+x.id+' · '+esc(x.method)+' · '+rp(x.total)+' · '+esc(x.status)+' · '+esc(x.payment)+'</p>').join("")+'</details>'+
    '<details><summary>Setoran ongkir dan pencairan</summary><p>Konfirmasi hanya setelah dana toko masuk ke rekening platform. Jangan bayar kurir lagi secara langsung.</p>'+
    d.funds.map(x=>'<article class="reviewBox">Pesanan #'+x.id+' · Kurir #'+x.courier+btn("Dana masuk "+rp(x.fee),"fund",x.id,x.fee)+'</article>').join("")+
    d.transfers.map(p=>'<p>Kurir #'+p.uid+' · '+rp(p.amount)+' · '+esc(p.status)+'<br>'+esc(p.ref)+(p.status==="PENDING"?btn("Cocokkan ID Xendit","reconcile",0,p.ref):"")+'</p>').join("")+'</details>'+
    '<details><summary>Laporan terbuka · '+d.reports.length+'</summary>'+d.reports.map(r=>'<article class="reviewBox">'+esc(r.kind)+' #'+r.target+' · '+esc(r.reason)+btn("Sembunyikan","hide",r.target,r.kind)+btn("Tandai ditinjau","resolve",r.id)+'</article>').join("")+'</details>'+
    '<details id="modList"><summary>Moderasi produk dan Ruang Pasar</summary>'+d.items.map(x=>'<article class="reviewBox">'+esc(x.kind)+' #'+x.target+' · Akun #'+x.owner+(x.src?'<details><summary>Lihat media</summary>'+(x.video?'<video controls preload="none" style="width:100%" src="'+esc(x.src)+'"></video>':'<img loading="lazy" alt="Pratinjau" src="'+esc(x.src)+'">')+'</details>':"")+'<p>'+esc(x.label)+'</p>'+btn(x.hidden?"Tampilkan kembali":"Sembunyikan",x.hidden?"release":"hide",x.target,x.kind)+'</article>').join("")+
    (page?btn("Sebelumnya","older"):"")+((page+1)*15<d.itemCount?btn("Selanjutnya","newer"):"")+'</details>'+btn("Buat titik pemulihan","checkpoint")+"</div></div>";
}
