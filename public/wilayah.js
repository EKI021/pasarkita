// Data Kemendagri 300.2.2-2138 Tahun 2025, cahyadsn/wilayah (MIT).
// Each row contains a district, regency, province and its villages.
let regionData;
function regionKey(value){
  return value.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
}
function regionIndex(rows){
  return rows.map(([district,city,province,...villages])=>({
    label:"Kec. "+district+", "+city+", "+province,
    area:regionKey([district,city,province].join(" ")),
    district:regionKey(district),
    villages:villages.map(name=>[regionKey(name),name])
  }));
}
function findRegions(index,text){
  const query=regionKey(text).replace(/\bpulay\b/g,"pulai")
    .replace(/\b(desa|kelurahan|kel|kec|kecamatan|kab|kabupaten|prov|provinsi)\b/g," ")
    .trim().replace(/ +/g," ");
  if(query.length<2)return [];
  const [first,...rest]=query.split(" ");
  const exact=[],prefix=[],other=[];
  for(const row of index){
    const match=(key,label)=>{
      if(!key.includes(first)||!rest.every(word=>key.includes(word)||row.area.includes(word)))return;
      const bucket=query===key||query.startsWith(key+" ")?exact:key.startsWith(first)?prefix:other;
      if(bucket.length<7)bucket.push(label);
    };
    match(row.district,row.label);
    for(const [key,name] of row.villages){
      if(key.includes(first))match(key,name+", "+row.label);
    }
    if(exact.length>=7)break;
  }
  return [...exact,...prefix,...other].slice(0,7);
}
function bindRegions(field,pin){
  const box=document.createElement("div");
  box.className="regionOptions";
  box.setAttribute("aria-live","polite");
  field.closest("label").after(box);
  field.autocomplete="off";
  let timer,version=0,selecting=false;
  function close(){
    clearTimeout(timer);
    version++;
    box.replaceChildren();
  }
  field.addEventListener("input",()=>{
    close();
    const query=field.value.trim(),current=version;
    if(selecting||query.length<2)return;
    timer=setTimeout(async()=>{
      box.textContent="Mencari wilayah…";
      try{
        regionData??=fetch("/wilayah-2025.json").then(r=>r.json()).then(regionIndex);
        const rows=await regionData;
        if(!box.isConnected||current!==version)return;
        const labels=findRegions(rows,query);
        box.textContent=labels.length?"Pilih desa atau kecamatan":"Tidak ditemukan. Coba nama desa saja atau lanjutkan secara manual.";
        for(const label of labels){
          const btn=document.createElement("button");
          btn.type="button";
          btn.textContent=label;
          btn.onclick=()=>{
            selecting=true;
            field.value=label;
            field.dispatchEvent(new Event("input",{bubbles:true}));
            selecting=false;
            pin.value="";
            pin.dispatchEvent(new Event("input",{bubbles:true}));
            field.focus();
            field.setSelectionRange(0,0);
          };
          box.append(btn);
        }
      }catch{
        regionData=null;
        if(current===version)box.textContent="Daftar wilayah belum dimuat. Alamat tetap bisa diketik manual.";
      }
    },180);
  });
  field.addEventListener("keydown",e=>{
    if(e.key==="ArrowDown"&&box.firstElementChild){e.preventDefault();box.firstElementChild.focus()}
    if(e.key==="Escape"&&box.textContent){e.preventDefault();close()}
  });
  box.onkeydown=e=>{
    if(e.key==="Escape"){e.preventDefault();close();field.focus()}
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();
      (e.key==="ArrowDown"?e.target.nextElementSibling||e.target:e.target.previousElementSibling||field).focus();
    }
  };
  field.form.addEventListener("click",e=>{if(e.target!==field&&!box.contains(e.target))close()});
}
