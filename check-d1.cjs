const {DatabaseSync}=require("node:sqlite");
const fs=require("node:fs");
const db=new DatabaseSync(":memory:");
try{
  const sql=fs.readFileSync(process.argv[2],"utf8");
  db.exec("PRAGMA trusted_schema=OFF");
  db.setAuthorizer((action)=>[require("node:sqlite").constants.SQLITE_ATTACH,require("node:sqlite").constants.SQLITE_DETACH].includes(action)?1:0);
  db.exec(sql);
  if(db.prepare("PRAGMA integrity_check").get().integrity_check!=="ok")throw Error("Integritas gagal");
  for(const table of ["totals","signups"]){
    const n=db.prepare("SELECT COUNT(*) n FROM "+table).get().n;
    console.log(table,n,"baris");
    if(!n)process.exitCode=1;
  }
  console.log(process.exitCode?"Periksa tabel kosong":"Uji pemulihan statistik di memori berhasil");
}finally{db.close()}
