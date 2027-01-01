import {travelPrice} from "./routes.mjs";
import {blocked} from "./review.mjs";

export function initTravel(db){
  db.exec(`CREATE TABLE IF NOT EXISTS trips(
    id INTEGER PRIMARY KEY AUTOINCREMENT, rider INTEGER, driver INTEGER,
    state TEXT, created INTEGER, origin TEXT, destination TEXT, start TEXT, finish TEXT,
    price INTEGER, meters INTEGER, vehicle TEXT, plate TEXT)`);
  db.exec("CREATE TABLE IF NOT EXISTS trip_progress(trip INTEGER,state TEXT,at INTEGER,PRIMARY KEY(trip,state))");
  db.exec("CREATE TABLE IF NOT EXISTS travel_quotes(token TEXT PRIMARY KEY,rider INTEGER,expires INTEGER,data TEXT)");
  db.exec("CREATE INDEX IF NOT EXISTS travel_expiry ON travel_quotes(expires)");
  if(!db.prepare("SELECT name FROM pragma_table_info('trips')").all().some(c=>c.name==="seconds"))
    db.exec("ALTER TABLE trips ADD COLUMN seconds INTEGER");
  db.exec("CREATE INDEX IF NOT EXISTS trips_available ON trips(state,created)");
  for(const role of ["rider","driver"])
    db.exec("CREATE INDEX IF NOT EXISTS trips_"+role+" ON trips("+role+",id)");
}
const current="state NOT IN ('done','cancelled') AND (state!='open' OR created>?)";
const cutoff=()=>Date.now()-900000;
const active=(db,id)=>db.prepare("SELECT * FROM trips WHERE (rider=? OR driver=?) AND "+current).get(id,id,cutoff());
const eligible=u=>u.category==="travelDriver"&&u.review==="approved"&&!blocked(u)&&u.vehicle&&u.plate&&u.phone;
const ready=u=>u.online&&eligible(u);
const busy=(s,id)=>s.orders.some(o=>o.courier===id&&!o.cancel&&o.times.length<6);
export function travelView(db,s,id){
  const u=s.users[id],driver=u?.category==="travelDriver";
  if(u?.category==="courier"&&!active(db,id))return;
  if(!driver&&u?.category!=="buyer"&&u?.category!=="courier")return;
  const progress=trip=>Object.fromEntries(db.prepare("SELECT state,at FROM trip_progress WHERE trip=?").all(trip).map(x=>[x.state,x.at]));
  const trip=active(db,id);
  if(trip){
    const peer=s.users[id===trip.driver?trip.rider:trip.driver];
    return {trip:{...trip,progress:progress(trip.id),name:peer?.name,phone:id===trip.rider?peer?.phone:undefined}};
  }
  const role=driver?"driver":"rider";
  const history=db.prepare("SELECT id,origin,destination,price,created,state,meters,seconds FROM trips WHERE "+role+"=? AND (state IN ('done','cancelled','expired') OR (state='open' AND created<=?)) ORDER BY id DESC LIMIT 5").all(id,cutoff())
    .map(r=>({...r,state:r.state==="open"?"expired":r.state,progress:progress(r.id)}));
  const occupied=driver&&busy(s,id);
  const offers=driver&&ready(u)&&!occupied?db.prepare("SELECT id,origin,destination,start,finish,price,meters,seconds,created FROM trips WHERE state='open' AND created>? ORDER BY created DESC LIMIT 30").all(cutoff()):[];
  // Only share a broad area until a driver has accepted.
  const area=(address,pin)=>{
    const parts=address.split(", ").filter(Boolean);
    return parts.length>2?parts.slice(-3,-1).join(", "):"Sekitar "+pin.split(",").map(x=>Number(x).toFixed(2)).join(", ");
  };
  return {history,occupied,offers:offers.map(({start,finish,origin,destination,...row})=>({
    ...row,origin:area(origin,start),destination:area(destination,finish)
  }))};
}
export function travel(db,s,id,b,check,str){
  const u=s.users[id],trip=active(db,id);
  if(b.action==="claim"){
    check(!trip,"Selesaikan TravelKita terlebih dahulu.");return;
  }
  const notify=(uid,label)=>{
    db.prepare("DELETE FROM notices WHERE audience=? AND seq IN (SELECT seq FROM notices WHERE audience=? ORDER BY seq DESC LIMIT -1 OFFSET 49)").run("u"+uid,"u"+uid);
    db.prepare("INSERT INTO notices(audience,label,view,ref,time) VALUES(?,?,?,?,?)").run("u"+uid,label,"travel",0,Date.now());
  };
  if(b.op==="request"){
    check(u.category==="buyer"&&!trip,"Periksa perjalanan yang masih aktif.");
    const quote=typeof b.quoteId==="string"&&db.prepare("SELECT data FROM travel_quotes WHERE token=? AND rider=? AND expires>?").get(b.quoteId,id,Date.now());
    check(quote,"Tarif sudah tidak berlaku. Hitung kembali rute perjalanan.");
    const {origin,destination,start,finish,price,meters,seconds}=JSON.parse(quote.data);
    check(price===travelPrice(meters,s.travelRates).price,"Tarif berubah. Hitung ulang rute sebelum memesan.");
    db.prepare("DELETE FROM travel_quotes WHERE rider=?").run(id);
    db.prepare("UPDATE trips SET state='expired',start=NULL,finish=NULL WHERE state='open' AND created<=?").run(cutoff());
    db.prepare("INSERT INTO trips(rider,state,created,origin,destination,start,finish,price,meters,seconds) VALUES(?,'open',?,?,?,?,?,?,?,?)")
      .run(id,Date.now(),origin,destination,start,finish,price,meters,seconds);
    const engaged=new Set(db.prepare("SELECT driver FROM trips WHERE state IN ('assigned','arrived','riding')").all().map(x=>x.driver));
    for(const [uid,driver] of s.users.entries()){
      if(eligible(driver)&&!engaged.has(uid))notify(uid,"Permintaan jemput baru di TravelKita");
    }
    return;
  }
  check(Number.isSafeInteger(b.tripId));
  if(b.op==="accept"){
    check(!trip&&ready(u)&&!busy(s,id)&&b.car===true,"Periksa status online, verifikasi dan kendaraan Anda.");
    const offer=db.prepare("SELECT rider FROM trips WHERE id=? AND state='open' AND created>?").get(b.tripId,cutoff());
    check(offer&&!blocked(s.users[offer.rider]),"Tawaran tidak tersedia. Muat ulang daftar.");
    db.prepare("UPDATE trips SET driver=?,vehicle=?,plate=?,state='assigned' WHERE id=?").run(id,u.vehicle,u.plate,b.tripId);
    db.prepare("INSERT INTO trip_progress VALUES(?,?,?)").run(b.tripId,"assigned",Date.now());
    notify(offer.rider,"Pengemudi TravelKita menuju titik jemput");return;
  }
  check(trip&&trip.id===b.tripId,"Perjalanan tidak aktif.");
  const driving=trip.driver===id;
  const transitions={
    cancel:[["open","assigned","arrived"].includes(trip.state),"cancelled","Perjalanan dibatalkan"],
    arrive:[driving&&trip.state==="assigned","arrived","Pengemudi tiba"],
    board:[!driving&&trip.state==="arrived","riding","Penumpang sudah naik"],
    finish:[driving&&trip.state==="riding","done","Perjalanan selesai"]
  };
  check(Object.hasOwn(transitions,b.op)&&transitions[b.op][0],"Status perjalanan sudah berubah.");
  const [,next,label]=transitions[b.op];
  const clear=["done","cancelled"].includes(next);
  db.prepare("UPDATE trips SET state=?,start=?,finish=? WHERE id=?").run(next,clear?null:trip.start,clear?null:trip.finish,trip.id);
  db.prepare("INSERT INTO trip_progress VALUES(?,?,?)").run(trip.id,next,Date.now());
  const other=driving?trip.rider:trip.driver;
  if(other!=null)notify(other,"TravelKita · "+label);
}
