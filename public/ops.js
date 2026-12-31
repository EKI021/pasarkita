function reportButton(kind,target){
  return id==null?"":B(I("flag")+" Laporkan",async()=>{
    const reason=prompt("Apa yang perlu ditinjau? Jangan sertakan data pribadi.");
    if(reason?.trim()){
      const r=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json","X-Pasar":"1"},body:JSON.stringify({action:"report",kind,target,reason})}).catch(()=>null);
      alert(r?.ok?"Laporan diterima.":"Belum terkirim. Periksa sesi atau coba lagi nanti.");
    }
  },"link");
}
function opsView(d,btn,page){
  const peak=Math.max(1,...d.growth.map(g=>g.n));
  return '<div class="devOverview"><div><section class="devSales">Penjualan selesai<strong>'+rp(d.sales)+'</strong><p>'+d.completed+' transaksi selesai · Ongkir '+rp(d.fees)+'</p><small>Nilai barang di luar ongkir. '+(d.synced===true?"D1 tersinkron.":d.synced===false?"Sinkronisasi D1 gagal.":"D1 belum terhubung.")+'</small></section>'+
    '<section class="devGrowth"><h3>Akun baru · 14 hari WIB</h3><div class="growth">'+d.growth.map(g=>'<div title="'+g.day+'"><small>'+g.n+'</small><meter max="'+peak+'" value="'+g.n+'"></meter><small>'+g.day.slice(-2)+'</small></div>').join("")+'</div></section></div><div class="devOps"><h3>Keuangan</h3><section class="reviewBox">Menunggu pemeriksaan transfer · '+d.manual.review+'<p>Kurir belum menyetor ke toko · '+rp(d.manual.cod)+'</p>Toko belum membayar ongkir · '+rp(d.manual.fee)+'</section><h3>Operasional</h3>'+
    '<details><summary>Transaksi terbaru</summary>'+d.transactions.map(x=>'<p>#'+x.id+' · '+esc(x.method)+' · '+rp(x.total)+' · '+esc(x.status)+' · '+esc(x.payment)+'</p>').join("")+'</details>'+
    '<details><summary>Laporan terbuka · '+d.reports.length+'</summary>'+d.reports.map(r=>'<article class="reviewBox">'+esc(r.kind)+' #'+r.target+' · '+esc(r.reason)+(r.kind==="user"?" · Periksa akun melalui pencarian ID.":btn("Sembunyikan","hide",r.target,r.kind))+btn("Tandai ditinjau","resolve",r.id)+'</article>').join("")+'</details>'+
    '<details id="modList"><summary>Moderasi produk dan Ruang Pasar</summary>'+d.items.map(x=>'<article class="reviewBox">'+esc(x.kind)+' #'+x.target+' · Akun #'+x.owner+(x.src?'<details><summary>Lihat media</summary>'+(x.video?'<video controls preload="none" style="width:100%" src="'+esc(x.src)+'"></video>':'<img loading="lazy" alt="Pratinjau" src="'+esc(x.src)+'">')+'</details>':"")+'<p>'+esc(x.label)+'</p>'+btn(x.hidden?"Tampilkan kembali":"Sembunyikan",x.hidden?"release":"hide",x.target,x.kind)+'</article>').join("")+
    (page?btn("Sebelumnya","older"):"")+((page+1)*15<d.itemCount?btn("Selanjutnya","newer"):"")+'</details>'+btn("Buat titik pemulihan","checkpoint")+"</div></div>";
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
