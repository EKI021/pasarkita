const fs=require("node:fs");
const [app,sha]=process.argv.slice(2);
if(!/^[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)+$/.test(app||"")||!/^([a-f0-9]{2}:){31}[a-f0-9]{2}$/i.test(sha||"")){
  throw Error("Masukkan ID aplikasi Android dan sidik jari SHA-256 sertifikat penandatanganan dari Play Console.");
}
const data=[{relation:["delegate_permission/common.handle_all_urls"],target:{
  namespace:"android_app",package_name:app,sha256_cert_fingerprints:[sha.toUpperCase()]
}}];
fs.mkdirSync("public/.well-known",{recursive:true});
fs.writeFileSync("public/.well-known/assetlinks.json",JSON.stringify(data,null,2)+"\n",{flag:"wx"});
