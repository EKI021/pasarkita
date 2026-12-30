function recipientFields(draft,checkout){
  const value=draft||u;
  return '<label>Nama penerima<input required name="recipient" autocomplete="shipping name" maxlength="80" value="'+esc(value.recipient||u.name||"")+'"></label>'+
    '<label>Alamat lengkap penerima<textarea required name="address" rows="3" maxlength="240" autocomplete="shipping street-address" placeholder="Ketik desa atau kecamatan, lalu tambahkan jalan dan nomor rumah">'+esc(value.address||"")+'</textarea></label>'+
    '<section class="deliveryCard recipientPin"><strong>Lokasi pengantaran</strong><small>'+
    (checkout?'Titik tujuan diperlukan untuk menghitung ongkir.':'Anda bisa menyimpan alamat tanpa pin dan melengkapinya saat checkout.')+'</small>'+
    B(I("locate-fixed")+" Gunakan GPS saat ini",useRecipientGPS,"stockBtn")+
    '<a id="findAddress" class="mapLink" target="_blank" rel="noopener noreferrer">Cari alamat di Google Maps ↗</a>'+
    '<label>Koordinat tujuan<input '+(checkout?'required ':'')+'autocomplete="off" name="destination" placeholder="Lintang, bujur atau tautan Google Maps" value="'+esc(value.destination||"")+'"></label>'+
    '<small>Jika penerima di tempat lain, tekan lama titik tujuan di Google Maps dan salin koordinatnya ke sini.</small>'+
    '<div role="status" id="pinStatus"></div><div id="pinLinks"></div></section>';
}
function fromMaps(input){
  let value=input.trim();
  if(value.startsWith("https://")){
    try{
      const url=new URL(value);
      if(!/^(?:(?:www|maps)\.)?google\.(?:com|co\.id)$/.test(url.hostname))return "";
      const path=decodeURIComponent(url.pathname);
      const pin=path.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/);
      value=pin?pin[1]+","+pin[2]:url.searchParams.get("query")||url.searchParams.get("q")||
        url.searchParams.get("destination")||path.match(/\/maps\/(?:place|search)\/([^/]+)/)?.[1]||"";
    }catch{return ""}
  }
  const coords=value.split(",");
  if(coords.length!==2||coords.some(x=>!/^[-+]?\d{1,3}(?:\.\d+)?$/.test(x.trim()))||
     Math.abs(+coords[0])>90||Math.abs(+coords[1])>180)return "";
  return coords.map(x=>(+x).toFixed(6)).join(",");
}
function bindRecipient(){
  const input=document.querySelector('#panel [name="destination"]');
  const address=input.form.elements.address;
  const find=$("findAddress");
  function search(){
    find.href=mapUrl(address.value.trim());
    find.hidden=!address.value.trim();
  }
  address.oninput=search;
  bindRegions(address,input);
  search();
  input.oninput=()=>{
    const pin=fromMaps(input.value);
    const msg=input.value&&!pin?"Tempel koordinat lintang, bujur. Untuk tautan pendek, buka dahulu di Google Maps dan salin koordinat pin.":"";
    input.setCustomValidity(msg);
    $("pinStatus").textContent=msg||(pin?"Pastikan pin sesuai alamat penerima.":"");
    el("pinLinks",pin?maps(pin,"Periksa pin di Google Maps")+
      B("Bagikan lokasi",()=>shareDestination(pin),"link"): "");
  };
  input.oninput();
}
function useRecipientGPS(){
  const input=document.querySelector('#panel [name="destination"]');
  const output=$("pinStatus");
  const fail=()=>{output.textContent="GPS tidak tersedia. Izinkan lokasi atau tempel koordinat dari Google Maps."};
  if(!navigator.geolocation)return fail();
  output.textContent="Mencari lokasi perangkat…";
  const old=input.value;
  navigator.geolocation.getCurrentPosition(({coords})=>{
    if(!input.isConnected||input.value!==old||!$("panel").open)return;
    input.value=coords.latitude.toFixed(6)+","+coords.longitude.toFixed(6);
    input.oninput();
    output.textContent="Lokasi perangkat terisi · Akurasi ±"+Math.round(coords.accuracy)+" m. Periksa pin sebelum memesan.";
  },fail,{enableHighAccuracy:true,maximumAge:0,timeout:15000});
}
async function shareDestination(pin){
  const url=mapUrl(pin);
  if(navigator.share){
    try{await navigator.share({title:"Lokasi pengantaran PasarKita",url});return}
    catch(e){if(e.name==="AbortError")return}
  }
  try{await navigator.clipboard.writeText(url);$("pinStatus").textContent="Tautan Google Maps disalin."}
  catch{prompt("Salin tautan Google Maps",url)}
}
