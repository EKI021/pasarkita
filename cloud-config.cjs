// Merge optional bindings into Wrangler's existing local configuration.
const fs=require("node:fs");
const file="wrangler.jsonc";
const config=JSON.parse(fs.readFileSync(file,"utf8"));
const [id,bucket]=process.argv.slice(2);
if(!id||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|-)$/i.test(id)||bucket&&!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket))
  throw Error("node cloud-config.cjs <UUID D1 atau -> [nama-bucket]");
function merge(k,v){config[k]=[...(config[k]||[]).filter(x=>x.binding!==v.binding),v]}
if(id!=="-")merge("d1_databases",{binding:"ANALYTICS",database_name:"pasarkita-analytics",database_id:id});
if(bucket)merge("r2_buckets",{binding:"MEDIA",bucket_name:bucket});
fs.writeFileSync("wrangler.local.jsonc",JSON.stringify(config,null,2)+"\n");
