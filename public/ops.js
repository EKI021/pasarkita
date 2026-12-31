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
  return '<article class="reviewBox"><b>Saldo tercatat</b><h2>'+rp(w.amount)+'</h2><p>'+(u.category==="courier"?"Ongkir non-COD yang sudah disetor.":"Penjualan uji melalui Xendit yang selesai. Pembayaran langsung tidak masuk saldo.")+' Minimal Rp10.000.</p>'+
    (!u.bankVerified||u.review!=="approved"?go("Verifikasi rekening","partner","primary"):
    '<p>'+esc(u.bank.split(" | ")[0])+' · ••••'+esc((u.bank.split(" | ")[1]||"").slice(-4))+'</p>'+
    (!w.ready?"Transfer bank belum diaktifkan.":w.amount<10000?"Saldo belum mencapai minimum.":B("Uji pencairan ke rekening",()=>{if(confirm("Simulasikan transfer seluruh saldo "+rp(w.amount)+" ke rekening terverifikasi?"))api("withdraw",{amount:w.amount},"earnings")},"primary")))+
    w.history.map(p=>'<hr><strong>'+rp(p.amount)+' · '+esc(p.status)+'</strong><p>'+when(p.time)+'<br>'+esc(p.ref)+'</p>'+
      (p.status!=="PENDING"?"":p.provider?B("Periksa status",()=>api("refreshTransfer",{ref:p.ref},"earnings")):"Hubungi bantuan untuk pemeriksaan. Dana tetap terkunci.")).join("")+'</article>';
}
function opsView(d,btn,page){
  const peak=Math.max(1,...d.growth.map(g=>g.n));
  return '<div class="devOverview"><div><section class="devSales">Penjualan selesai<strong>'+rp(d.sales)+'</strong><p>'+d.completed+' transaksi selesai · Ongkir '+rp(d.fees)+'</p><small>Nilai barang di luar ongkir. '+(d.synced===true?"D1 tersinkron.":d.synced===false?"Sinkronisasi D1 gagal.":"D1 belum terhubung.")+'</small></section>'+
    '<section class="devGrowth"><h3>Akun baru · 14 hari WIB</h3><div class="growth">'+d.growth.map(g=>'<div title="'+g.day+'"><small>'+g.n+'</small><meter max="'+peak+'" value="'+g.n+'"></meter><small>'+g.day.slice(-2)+'</small></div>').join("")+'</div></section></div><div class="devOps"><h3>Pusat Keuangan</h3>'+financeCenter(d,btn)+'<h3>Operasional</h3>'+
    '<details><summary>Transaksi terbaru</summary>'+d.transactions.map(x=>'<p>#'+x.id+' · '+esc(x.method)+' · '+rp(x.total)+' · '+esc(x.status)+' · '+esc(x.payment)+'</p>').join("")+'</details>'+
    '<details><summary>Setoran ongkir dan pencairan</summary><p>Konfirmasi hanya setelah dana toko masuk ke rekening platform. Jangan bayar kurir lagi secara langsung.</p>'+
    d.funds.map(x=>'<article class="reviewBox">Pesanan #'+x.id+' · Kurir #'+x.courier+btn("Dana masuk "+rp(x.fee),"fund",x.id,x.fee)+'</article>').join("")+
    d.transfers.map(p=>'<p>Mitra #'+p.uid+' · '+rp(p.amount)+' · '+esc(p.status)+'<br>'+esc(p.ref)+(p.status==="PENDING"?btn("Cocokkan ID Xendit","reconcile",0,p.ref):"")+'</p>').join("")+'</details>'+
    '<details><summary>Laporan terbuka · '+d.reports.length+'</summary>'+d.reports.map(r=>'<article class="reviewBox">'+esc(r.kind)+' #'+r.target+' · '+esc(r.reason)+btn("Sembunyikan","hide",r.target,r.kind)+btn("Tandai ditinjau","resolve",r.id)+'</article>').join("")+'</details>'+
    '<details id="modList"><summary>Moderasi produk dan Ruang Pasar</summary>'+d.items.map(x=>'<article class="reviewBox">'+esc(x.kind)+' #'+x.target+' · Akun #'+x.owner+(x.src?'<details><summary>Lihat media</summary>'+(x.video?'<video controls preload="none" style="width:100%" src="'+esc(x.src)+'"></video>':'<img loading="lazy" alt="Pratinjau" src="'+esc(x.src)+'">')+'</details>':"")+'<p>'+esc(x.label)+'</p>'+btn(x.hidden?"Tampilkan kembali":"Sembunyikan",x.hidden?"release":"hide",x.target,x.kind)+'</article>').join("")+
    (page?btn("Sebelumnya","older"):"")+((page+1)*15<d.itemCount?btn("Selanjutnya","newer"):"")+'</details>'+btn("Buat titik pemulihan","checkpoint")+"</div></div>";
}
function financeCenter(d,btn){
  const labels={pending:"Menunggu pembayaran",held:"Ditahan sampai pesanan selesai",merchant:"Hak toko siap dicairkan",courier:"Hak kurir siap dicairkan",inFlight:"Sedang dicairkan",paidOut:"Sudah dicairkan",refundPending:"Pengajuan refund",refunded:"Refund tercatat"};
  return '<section class="reviewBox"><small>Tagihan uji dan setoran ongkir · Komisi platform belum diterapkan</small>'+
    Object.entries(labels).map(([k,label])=>'<p>'+label+' · <b>'+rp(d.finance[k])+'</b></p>').join("")+
    d.issues.map(x=>'<p>Periksa tagihan di Xendit · '+esc(x)+'</p>').join("")+
    d.refunds.map(x=>'<article class="reviewBox">#'+x.id+' · '+rp(x.amount)+'<p>'+esc(x.invoice)+'</p>'+btn("Catat refund uji eksternal","confirmRefund",x.id)+btn("Tolak permintaan","denyRefund",x.id)+'</article>').join("")+'</section>';
}
function financeReport(){
  const driver=u.category==="courier";
  const rows=orders.filter(o=>!o.cancel&&!o.offer&&o.times.length===6&&(driver?o.courier:o.owner)===id);
  const net=o=>driver?o.fee:o.total-o.fee;
  const day=t=>new Date(t+25200000).toISOString().slice(0,10);
  const today=day(Date.now());
  const sum=start=>rp(rows.reduce((n,o)=>n+(day(o.times[5])>=start?net(o):0),0));
  function download(){
    const csv=["Pesanan,Tanggal WIB,Metode,Bruto IDR,Ongkir IDR,Hak mitra IDR",...rows.map(o=>[o.id,day(o.times[5]),String(o.method).replace(/[^A-Za-z ]/g,""),o.total,o.fee,net(o)].join(","))].join("\r\n");
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));
    a.download="PasarKita-"+today+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  }
  return '<section class="deliveryCard"><b>Laporan transaksi selesai · WIB</b>Hari ini · '+sum(today)+'<br>7 hari terakhir · '+sum(day(Date.now()-6*86400000))+'<br>Bulan ini · '+sum(today.slice(0,7))+'<small>Termasuk pembayaran langsung. Biaya layanan belum diterapkan.</small>'+
    (rows.length?B("Unduh laporan CSV",download,"link"):"Belum ada transaksi selesai.")+'</section>';
}
