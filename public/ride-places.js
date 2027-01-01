// GeoNames ID, CC BY 4.0. See TRAVEL.md and scripts/travel-index.py.
const travelRegions=(()=>{
  const cache=new Map();
  const normalize=s=>s.toLowerCase().replace(/\bpulay\b/g,"pulai").replace(/\bmuko\s+muko\b/g,"mukomuko")
    .replace(/\b(desa|kelurahan|kel|kec|kecamatan|kab|kabupaten|prov|provinsi|kota)\b/g," ")
    .replace(/[^a-z0-9]+/g," ").trim();
  return async text=>{
    const q=normalize(text);
    if(q.length<3)return [];
    const letter=q[0];
    if(!cache.has(letter)){
      if(cache.size>=4)cache.delete(cache.keys().next().value);
      cache.set(letter,fetch("/geo/"+letter+".json?v=473").then(r=>r.json()).then(data=>data.map(([label,y,x,city])=>({
        label,pin:y.toFixed(6)+","+x.toFixed(6),city,key:normalize(label),name:normalize(label.split(",")[0])
      }))).catch(()=>{cache.delete(letter);return []}));
    }
    const words=q.split(" "),results=new Map();
    for(const item of await cache.get(letter)){
      if(!item.name.startsWith(words[0])||!words.every(w=>item.key.includes(w)))continue;
      const exact=item.name===q||q.startsWith(item.name+" ");
      const score=(exact?20:0)+(item.key===q?10:0)+(item.city?3:0)+(/^kota /i.test(text)&&/^kota /i.test(item.label)?8:0);
      if(!results.has(item.label)||results.get(item.label).score<score)results.set(item.label,{...item,score});
    }
    return [...results.values()].sort((a,b)=>b.score-a.score).slice(0,5);
  };
})();
