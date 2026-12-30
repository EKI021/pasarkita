import {point} from "./delivery.mjs";

export async function places(key,body,check){
  const {sessionToken,placeId,input}=body;
  check(typeof sessionToken==="string"&&/^[a-f0-9-]{36}$/i.test(sessionToken));
  const headers={"X-Goog-Api-Key":key,"Content-Type":"application/json"};
  const base="https://places.googleapis.com/v1/places";
  const options={headers,signal:AbortSignal.timeout(6500),redirect:"error"};
  let url=base+":autocomplete";
  if(placeId!==undefined){
    check(typeof placeId==="string"&&/^[\w-]{1,256}$/.test(placeId));
    url=base+"/"+placeId+"?languageCode=id&sessionToken="+sessionToken;
    headers["X-Goog-FieldMask"]="formattedAddress,location";
  }else{
    check(typeof input==="string"&&input.trim().length>=3&&input.length<=240);
    options.method="POST";
    options.body=JSON.stringify({input,sessionToken,languageCode:"id",includedRegionCodes:["id"]});
  }
  const data=await fetch(url,options).then(r=>r.ok?r.json():null).catch(()=>null);
  check(data,"Google Maps tidak tersedia. Gunakan GPS atau tempel koordinat.");
  if(placeId){
    const loc=data.location;
    check(data.formattedAddress&&data.formattedAddress.length<=240&&loc,"Pilih lokasi lain.");
    return {address:data.formattedAddress,pin:point(loc.latitude+","+loc.longitude,check)};
  }
  return {items:(data.suggestions||[]).map(s=>s.placePrediction)
    .filter(p=>p?.placeId&&p.text?.text).slice(0,5).map(p=>({placeId:p.placeId,label:p.text.text}))};
}
