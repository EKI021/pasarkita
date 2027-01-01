let providers = {},
  googleLoader;
function mountGoogle(target) {
  if (!googleLoader)
    googleLoader = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.onerror = reject;
      script.onload = () => {
        window.google.accounts.id.initialize({
          client_id: providers.googleId,
          auto_select: false,
          callback: ({ credential }) => {
            if (!$("panel").open || !["login", "register"].includes(view))
              return;
            const category = $("panel").querySelector("[name=category]:checked")?.value;
            api("google", { credential, intent: view, category }, "home");
          },
        });
        resolve();
      };
      document.head.append(script);
    });
  googleLoader
    .then(() => {
      if (target.isConnected) {
        target.textContent = "";
        window.google.accounts.id.renderButton(target, {
          theme: "outline",
          size: "large",
          text: "continue_with",
          locale: "id",
          width: Math.min(320, target.clientWidth),
        });
      }
    })
    .catch(() => {
      googleLoader = null;
      target.textContent =
        "Google tidak dapat dimuat. Buka di browser biasa dan coba lagi.";
    });
}
const $ = (id) => document.getElementById(id),
  el = (id, s) => ($(id).innerHTML = s),
  I = (n) => '<i data-lucide="' + n + '"></i>',
  icons = () => lucide.createIcons(),
  esc = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;"),
  rp = (n) => "Rp" + n.toLocaleString("id-ID"),
  B = (label, act, cls = "") =>
    `<button type=button class="${cls}" data-handler="${bind(act)}">${label}</button>`,
  go = (label, v, c) => B(label, () => show(v), c),
  cats = [
    "Elektronik",
    "Fashion",
    "Frozen Food",
    "Kecantikan",
    "Rumah",
    "Olahraga",
    "Mainan",
    "Otomotif",
    "Lainnya",
    "Buku",
    "Kerja",
    "Sembako",
  ],
  statusList = [
    "Pesanan dibuat",
    "Sedang dikemas",
    "Siap dijemput",
    "Diambil kurir",
    "Sedang diantar",

    "Selesai",
  ];
let u,
  id,
  products,
  orders,
  idx = 0,
  filter = "",
  cat = -1,
  view,
  key,
  sort = "",
  timer;

$("hero").onpointermove = (e) => {
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    $("hero").querySelector("img").style.transform =
      "translateX(" + (e.clientX / innerWidth - 0.5) * 16 + "px) scale(1.015)";
};
const categoryIcon = i => i === 2 ? "frozen-food.svg" : "c" + i + ".png";
const category = (c, i) =>
  B(
    '<img alt="" style="background:' +
      [
        "#e7f3ff",
        "#f3ebff",
        "#fff2d9",
        "#ffebf2",
        "#dff8ed",
        "#ffebe0",
        "#fff5d8",
        "#e5efff",
        "#e6f7ee",
      ][i % 9] +
      '" src="' + categoryIcon(i) + '">' +
      c,
    () => browse(i),
    "category",
  );
const appMode =
  new URLSearchParams(location.search).get("app") === "1" ||
  navigator.standalone ||
  matchMedia("(display-mode: standalone), (max-width: 740px)").matches ||
  /Android|iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function init() {
  el(
    "copy",
    "<div class=tag> PASARKITA </div><h1>Belanja<br><span>lokal</span></h1><p>Temukan Produk indonesia Bangga Lokal</p>" +
      B("Jelajahi " + I("arrow-right"),()=> $("results").scrollIntoView({behavior:"smooth"}),"primary"),
  );
  el(
    "cats",
    [2,1,4,0,3,5,6,7].map(i=>category(cats[i],i)).join("") +
      go(
        '<img alt="" style="background:#eff4f2" src=c8.png>Semua',
        "cats",
        "category",
      ),
  );
  api(undefined,{},resetToken?"reset":undefined);
}
function selectTab(v){
  const tab=({track:"orders",orderChat:"inbox",dm:"inbox",support:"inbox",settings:"account",checkout:"cart",foodCart:"cart",add:"seller",stock:"seller"})[v]||v;
  for(const btn of $("mobile").children)btn.classList.toggle("activeTab",btn.dataset.view===tab);
}
$("panel").addEventListener("close",()=>selectTab("home"));
function navigation(seller){
  el(
    "mobile",
    (u.category==="travelDriver"?[["house","Beranda","home"],["map-pin","Perjalanan","travel"],["settings","Mobil","driverSettings"],["message-circle","Chat","inbox"],["user","Akun","account"]]:u.category==="courier"?[["house","Beranda","home"],["package","Tugas","orders"],["wallet","Pendapatan","earnings"],["message-circle","Chat","inbox"],["user","Akun","account"]]:seller ? [["house","Beranda","home"],[isKitchen()?"utensils":"store",isKitchen()?"Menu":"Produk","seller"],["package","Pesanan","orders"],["message-circle","Chat","inbox"],["user","Akun","account"]] : [
      ["house", "Beranda", "home"],
      ["layout-grid", "Kategori", "cats"],
      ["shopping-cart", "Keranjang", "cart"],
      ["package", "Pesanan", "orders"],
      ["user", "Akun", "account"],
    ])
      .map(([i, l, v]) => `<button data-view="${v}">${I(i)+l}</button>`)
      .join(""),
  );
}
let activation = JSON.parse(sessionStorage.getItem("activation") || "null");
async function api(action, data = {}, dest, k) {
  if (
    action &&
    id === null &&
    !["forgot","reset","google", "register", "login", "verify", "resend"].includes(action)
  )
    return show("login");
  if (["verify", "resend"].includes(action))
    data.challenge = activation?.challenge;
  orderRevision++;
  if (action === "quote") data.cart = JSON.stringify(data.basket==="food"?(u.foodCart||{}):u.cart);
  try {
    let r = await fetch("/api", {
        method: "POST",
        headers: { "X-Pasar": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, action }),
      }),
      d = await r.json();
    if (r.status === 401) {
      panels.clear();
      location.reload();
      return;
    }
    if (!r.ok) throw Error(d.error || "Gagal memproses data");
    orderRevision++;
    if(action&&action!=="sound")panels.saved();
    if(["checkout","logout","verify","login","google"].includes(action))panels.clear();
    if(action==="forgot")return show("sent");
    if(action==="reset"){
      resetToken=null;
      sessionStorage.removeItem("activation");
      location.replace("/?passwordChanged=1");
      return;
    }
    if(action==="quote"){
      checkoutDraft={...data,...d};
      return show("confirmOrder");
    }
    if(["logout","address","checkout","login","verify","cart"].includes(action))checkoutDraft=null;
    if (d.challenge) d.retryAt = Date.now() + 60000;
    if (d.pending || d.challenge) {
      activation = d;
      sessionStorage.setItem("activation", JSON.stringify(d));
      return show("verify");
    }
    ({ u, id, products, orders, providers } = d);
    network=d.community;
    receiveNotices(d);
    providers.canIncreaseStock = d.canIncreaseStock;
    if (id !== null || action === "logout") {
      activation = null;
      sessionStorage.removeItem("activation");
    }
    if (action === "verify" || action === "google") {
      dest = isMerchant() && !u.shop ? "seller" : "home";
      note("Email terverifikasi. Akun Anda aktif.");
    }
    document.body.classList.toggle("signedOut", !!appMode && id === null);
    document.body.classList.remove("loading");
    render();
    if(location.search==="?passwordChanged=1"){
      history.replaceState(null,"","/");
      show("login");
      $("orderNotice").textContent="Kata sandi berhasil diubah. Silakan masuk kembali.";
    }
    if (providers.practice && !$("practiceFlag")) {
      const flag = document.createElement("div");
      flag.id = "practiceFlag";
      flag.textContent = "Latihan lokal · OTP di terminal · Data sementara";
      flag.style = "background:#fff0bd;text-align:center;padding:8px";
      document.body.prepend(flag);
    }
    if (dest) show(dest, k);
    mobilePush.session();
    const shortcut=new URLSearchParams(location.search).get("menu");
    if(id!==null&&["inbox","orders"].includes(shortcut)){
      history.replaceState(null,"","/?app=1");
      show(shortcut);
    }
    if(action==="pickup"||action==="dispatch")$("orderNotice").textContent="Titik jemput tersimpan.";
    if(!network && action==="social")throw Error("Jalankan server versi 1.2.0.");

    if (!openedLink && network) {
      const hit=new URLSearchParams(location.search).get("buka")?.match(/^(product|post):(\d+)$/);
      if(hit && (!appMode || id!==null)){
        openedLink=true;
        const n=Number(hit[2]);
        if(hit[1]==="product"&&products[n])show("detail",n);
        else if(hit[1]==="post"&&network.posts[n]?.key)show("post",n);
        else note("Tautan tidak tersedia");
      }
    }
    if(action==="social"&&data.op==="comment")$("discussion")?.scrollIntoView();
    if(action==="social"&&data.op==="rate"){
      const reviews=$("panel").querySelector(".reviews");
      reviews.open=true;
      reviews.scrollIntoView();
    }
  } catch (e) {
    if (document.body.classList.contains("loading")) {
      el(
        "toast",
        "Tidak dapat memuat PasarKita. " +
          B("Coba lagi", () => location.reload()),
      );
      return;
    }
    if(action==="travel"&&data.op==="request"&&e.message.startsWith("Tarif"))$("rideMap")?.retryQuote?.();
    if ($("panel").open) $("error").textContent = e.message;
    else note(e.message);
  }
}
function note(s) {
  $("toast").textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => el("toast", ""), 2700);
}
function productPhoto(p,cls){
  const image=`<img class="${cls}" src="${p.img}" alt="${esc(p.name)}">`;
  if(p.stock!==0)return image;
  return `<div class="soldPhoto">${image}<span class="soldBadge">${I("package-x")} Stok habis</span></div>`;
}
function render() {
  const inboxButton=id==null?"":'<button class="chatLaunch" aria-label="Chat" data-view="inbox">'+I("message-circle")+'Chat</button>';
  const seller=isMerchant();
  document.body.classList.toggle("foodMode",isKitchen());
  navigation(seller);
  selectTab($("panel").open?view:"home");
  document.body.classList.toggle("sellerMode",seller);
  el("foodPortal",seller?"":(u.category==="buyer"?go(I("store")+" Semua toko · Cari terdekat hingga 20 km "+I("arrow-right"),"directory","shopLaunch"):"")+serviceTiles());
  el("community", id!==null && network ? navSocial() : go(I("users")+" Ruang Pasar","feed","link"));
  const travelDriver=u.category==="travelDriver",driver=travelDriver||u.category==="courier";
  document.body.classList.toggle("driverMode",driver);
  if(!driver||travelDriver)stopDriver();
  if(seller||driver){
    el("head",'<div class="bar"><button id="logo" data-view="home"><img alt="" width="36" src="logo.svg">PasarKita</button>'+
      '<span class="roleLabel">'+(isKitchen()?"PasarFood":seller?"Penjual":travelDriver?"TravelKita":"Kurir")+'</span><div class="push"></div>'+inboxButton+
      '<button aria-label="Notifikasi" data-view="alerts">'+I("bell")+bellCount()+'</button>'+
      go((u.avatar?'<img class="courierFace" alt="" src="'+esc(u.avatar)+'">':I("user"))+" Akun","account","avatar")+'</div>');
    if(travelDriver)travelDashboard();else if(driver)driverDashboard();else if(isKitchen())kitchenDashboard();else sellerDashboard();
    el("grid","");
    icons();
    return;
  }
  el("sellerTools","");
  let count = Object.values(u.cart).reduce((a, b) => a + b, foodCount());
  el(
    "head",
    `<div class=bar><button id=logo data-view="home"><img alt="" width=36 style="border-radius:10px" src="logo.svg">PasarKita</button>
<form class=search><input name=q type=search placeholder="Cari produk, kategori, atau toko..." value="${esc(filter)}"><button aria-label=Cari>${I("search")}</button></form>
${inboxButton}<button aria-label=Favorit data-view="fav">${I("heart")}</button><button aria-label=Notifikasi data-view="alerts">${I("bell")}${bellCount()}</button><button aria-label=Keranjang data-view="cart">${I("shopping-cart")}${count ? "<span class=badge>" + count + "</span>" : ""}</button>
${id === null ? go("Masuk", "login", "primary") : go("<b>" + esc(u.name.slice(0, 1).toUpperCase()) + "</b><span>" + esc(u.name.split(" ")[0].slice(0, 12)) + "</span>" + I("chevron-down"), "account", "avatar")}</div>
<div class="flex sub">${go(I("map-pin") + "Kirim ke <b>" + esc(u.address.slice(0, 22) || "Pilih alamat") + "</b>" + I("chevron-down"), "address")}${go(I("package") + "Pesanan Saya", "orders", "push")}</div>`,
  );
  let list = products.filter(
    (p) =>
      !p.deleted && !p.food && (cat === -2 ? p.off : cat < 0 || p.cat === cat) &&
      [p.name, p.shop, cats[p.cat]]
        .join(" ")
        .toLowerCase()
        .includes(filter.toLowerCase()),
  );
  if (sort === "low") list.sort((a, b) => a.price - b.price);
  if (sort === "new") list.reverse();
  let home = cat === -1 && !filter;
  el(
    "results",
    home
      ? "<h2>Produk Pilihan</h2>" +
          B("Lihat Semua" + I("chevron-right"), () => browse(-3), "link")
      : "<h2>" +
          esc(
            filter ||
              cats[cat] ||
              (cat === -2 ? "Promo Spesial" : "Semua Produk"),
          ) +
          '</h2><select class=push><option value="">Urutkan</option><option value=low>Termurah</option><option value=new>Terbaru</option></select>' +
          go("Reset", "home", "link"),
  );
  if (!home) $("results").querySelector("select").value = sort;
  el(
    "grid",
    list
      .map(
        (p) =>
          `<article class=card tabindex=0 data-detail="${p.id}">${productPhoto(p,"photo")}${p.off ? "<span class=discount>-" + p.off + "%</span>" : ""}<button aria-label=Favorit class="heart ${u.fav.includes(p.id) ? "liked" : ""}" data-fav="${p.id}">${I("heart")}</button><div class=info>${esc(p.name)}<div class=price>${rp(p.price)}</div>${p.off ? "<del>" + rp(p.basePrice||p.price) + "</del><br>" : ""}<small>${esc(p.shop)}${p.stock===0?"":" · Stok "+p.stock}</small>${cardSummary(p.id)}</div></article>`,
      )
      .join("") || '<div class="box blank">Belum ada produk di sini.</div>',
  );
  icons();
}
function browse(i, q = "") {
  $("panel").close();
  cat = i;
  filter = q.trim();
  sort = "";
  render();
  $("results").scrollIntoView({ block: "start" });
}
function form(action, body, label, dest, k) {
  return `<form data-action="${action}" data-dest="${dest}" data-key="${k ?? ""}">${body}<button class=primary>${label}</button></form>`;
}
async function shrink(file, max) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((done) => c.toBlob(done, "image/jpeg", 0.85));
  } catch {
    return null;
  }
}
async function submitForm(e, a, d, k) {
  e.preventDefault();
  let data = Object.fromEntries(new FormData(e.target));
  if(a==="pickup"||a==="dispatch")data.pickup=fromMaps(data.pickup);
  if(a==="quote"||a==="address"){
    data.destination=fromMaps(data.destination);
    data.recipient=data.recipient.trim();
    data.address=data.address.trim();
  }
  if(a==="step"){data.n=Number(data.n);data.prep=Number(data.prep)}
  if(a==="social"){
    for(const n of ["parent","peer","stars"])if(n in data)data[n]=Number(data[n]);
    if(data.media){
      if(data.media.size>(data.media.type==="video/mp4"?10000000:5000000))return el("error","Ukuran media terlalu besar.");
      const file=data.media.type==="video/mp4"?data.media:await shrink(data.media,1440);
      if(!file)return el("error","Foto tidak valid.");
      data.media=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>resolve("");reader.readAsDataURL(file)});
    }
  }
  if(a==="reset"){
    if(data.password!==data.confirm)return el("error","Kedua kata sandi harus sama.");
    delete data.confirm;
    data.token=resetToken;
  }
  if(a==="hours")data.zone=Number(data.zone);
  if(a==="privacy")data.invites=!!data.invites;
  if(a==="editProfile"){
    if(!data.img?.size)delete data.img;
    data.removeAvatar=!!data.removeAvatar;
    if(data.removeAvatar&&data.img)return el("error","Pilih ganti atau hapus foto.");
  }
  if(a==="driverSettings")data.sound=!!data.sound;
  if(a==="discount")data.off=Number(data.off);
  if(a==="review")data.stars=Number(data.stars);
  if((a==="dispatch"||a==="delivered"||a==="driverSettings")&&!data.img?.size)delete data.img;

  if (data.img) {
    if (data.img.size > 2000000) return el("error", "Maksimal 2 MB");
    data.img = await shrink(data.img,["editProfile","driverSettings"].includes(a)?320:1200);
    if (!data.img) return el("error", "Foto tidak valid.");
    data.img = await new Promise((resolve) => {
      let r = new FileReader();
      r.onerror = () => resolve("");
      r.onload = () => resolve(r.result);
      r.readAsDataURL(data.img);
    });
    if(!data.img)return el("error","Foto tidak terbaca.");
  }
  if (k !== undefined) data.id = k;
  const submit = e.target.querySelector("button.primary");
  if (submit.disabled) return;
  const label = submit.textContent;
  submit.disabled = true;
  submit.textContent = "Memproses…";
  try {
    await api(a, data, d, k);
  } finally {
    submit.disabled = false;
    submit.textContent = label;
  }
}
const field = (n, l, t = "text", v = "") =>
  `<label>${l}<input required type="${t}" name="${n}" value="${esc(v)}"></label>`;
const item = (p, extra = "") =>
  `<div class="flex item"><img src="${p.img}" alt=""><div><b>${esc(p.name)}</b><br>${rp(p.price)}</div>${extra}</div>`;
const empty = "<p>Belum ada data.</p>",
  state = (o) => (o.cancel ? "Dibatalkan" : statusList[o.times.length - 1]);
function show(v, k) {
  if(["courier","seller","food","travelDriver"].includes(u?.category)&&["cart","foodCart","checkout","foodCheckout","confirmOrder","fav","address","food","cats"].includes(v))v=isMerchant()?"seller":"home";
  if (
    id === null &&
    !["forgot","reset","sent","food", "detail", "post", "cats", "home", "login", "register", "verify"].includes(v)
  )
    v = "login";
  if(v==="confirmOrder"&&!checkoutDraft)v="cart";
  if(["newDish","add"].includes(v)&&u.review&&u.review!=="approved")v="partner";
  if(!panels.enter(v,k))return;
  $("panel").classList.toggle("devScreen",v==="developer");
  view = v;
  selectTab(v);
  key = k;
  let t = "",
    s = "",
    p = products[k],
    o = orders.find((x) => x.id === k&&!x.offer),
    isFood = v==="foodCart"||v==="foodCheckout",
    basket = isFood?(u.foodCart||{}):u.cart,
    cart = Object.keys(basket).map((x) => products[x]),
    total = cart.reduce((n, p) => n + p.price * basket[p.id], 0);
  switch (v) {
    case "partner":t="Verifikasi mitra";s=partnerPage();break;
    case "developer":t="Team IT · PasarKita";s=u.developer?developerPage():"Akses ditolak";break;
    case "shopReviews":
      t="Ulasan pelanggan";s=shopReviews();break;
    case "earnings":
      t="Pendapatan";s=financeReport()+(u.category==="courier"?earnings():"");break;
    case "driverSettings":
      t=u.category==="travelDriver"?"Mobil TravelKita":"Profil kurir";s=driverSettings();break;
    case "home":
      $("panel").close();
      cat = -1;
      filter = sort = "";
      render();
      scrollTo(0, 0);
      return;
    case "cats":
      t = "Semua Kategori";
      s =
        "<div class=allcats>" +
        cats.map(category).join("") +
        "</div>" +
        B("Semua Produk", () => browse(-3), "primary");
      break;
    case "fav":
      t = "Favorit";
      s =
        u.fav
          .map((i) =>
            item(
              products[i],
              (products[i].stock===0?'<small class="soldText">Stok habis</small>':"")+B("Lihat", () => show("detail", i)),
            ),
          )
          .join("") || empty;
      break;
    case "profile": case "friends": case "feed": case "post": case "dm":
      if(!network){t="Ruang Pasar";s="Jalankan ulang server versi 1.2.0.";break;}
      [t,s]=socialScreen(v,k);
      break;
    case "travel": t="TravelKita";s=travelScreen();break;
    case "food":
      t="Pasar Food";s=foodScreen(k);break;
    case "newDish":
      if(!isKitchen()&&!u.foodOpen)return show("seller");
      if(needsSetup())return show(u.shop?"dispatch":"seller");
      t="Tambah menu";s=menuEditor();break;
    case "directory":
      t="Daftar toko";s=shopDirectory();break;
    case "discount":
      if(!p||p.deleted||p.owner!==id)return show("seller");
      t="Atur diskon";s=discountForm(p);break;
    case "detail":
      if(!p||p.deleted){t="Produk tidak tersedia";s="Produk sudah dihapus oleh toko.";break}
      t = p.food?"Detail menu":"Detail Produk";
      {
        const shopper=!["seller","courier","food","travelDriver"].includes(u.category);
        const sold=p.stock===0;
        const favorite=u.fav.includes(k);
        const category=p.food?esc(p.food)+" · "+p.prep+" menit":cats[p.cat];
        s=productPhoto(p,"detail")+
          `<section class="productSheet">
            <div class="productMeta">${I("store")}<strong>${esc(p.shop)}</strong><span>${category}</span></div>
            <h3>${esc(p.name)}</h3>
            <div class="productCost"><div class="price">${priceLabel(p)}</div>${sold?"":"<small>Stok "+p.stock+"</small>"}</div>
            ${p.desc?"<p>"+esc(p.desc)+"</p>":""}
          </section>`;
        if(sold&&shopper){
          s+='<div class="stockNotice">'+I("package-open")+
            '<div><strong>Belum bisa dipesan</strong><small>Stok di toko ini sudah habis.</small></div>'+
            B(I("refresh-cw")+" Cek stok",()=>api(undefined,{},"detail",k),"stockCheck")+'</div>';
        }
        if(p.owner===id)s+=go("Kelola produk","seller","primary");
        else if(shopper&&!sold)s+=p.food?foodActions(p):B("Tambah ke Keranjang",()=>api("cart",{id:k,delta:1},"cart"),"primary");
        if(p.food&&u.category==="buyer")s+=B("Lihat menu restoran",()=>show("food",p.owner),"link")+(foodCount()?go("Keranjang Food","foodCart","link"):"");
        s+='<div class="productTools">'+(shopper?B(I("heart")+(favorite?"Hapus dari favorit":"Simpan favorit"),
          ()=>api("fav",{id:k},"detail",k),favorite?"liked":""):"")+reportButton("product",k)+'</div>';
      }
      if(network)s+='<div class="personRow">Penjual '+person(p.owner)+connect(p.owner)+'</div>'+conversation("product",k);
      break;
    case "foodCart":
    case "cart":
      t = isFood?"Keranjang Food":"Keranjang";
      s = cart.length
        ? cart
            .map((p) =>
              item(
                p,
                B("−", () => api("cart", { id: p.id, delta: -1 }, v)) +
                  basket[p.id] +
                  B("+", () => api("cart", { id: p.id, delta: 1 }, v)),
              ),
            )
            .join("") +
          (isFood&&cart.some(x=>!x.open)?foodClosed(cart.find(x=>!x.open),v):B("Checkout · " + rp(total),()=>api(undefined,{},isFood?"foodCheckout":"checkout"),"primary")) +
          (isFood?B("Tambah menu lain",()=>show("food",cart[0].owner)):B("Lanjut belanja", () => $("panel").close()))
        : "Keranjang masih kosong";
      if(!isFood&&foodCount())s=go("Keranjang Food · "+foodCount()+" porsi","foodCart","primary")+s;
      if(isFood)s+=go("Semua restoran","food","link");
      break;
    case "foodCheckout":
    case "checkout":
      if(checkoutDraft && (checkoutDraft.basket==="food")!==isFood) checkoutDraft=null;
      t=isFood?"Checkout Food":"Checkout";
      if(!cart.length)return show(isFood?"foodCart":"cart");
      if(isFood&&cart.some(x=>!x.open)){
        s=foodClosed(cart.find(x=>!x.open),v)+go("Kembali ke keranjang","foodCart");
        break;
      }
      if(cart.some(x=>x.pickupReady===false)){
        const names=[...new Set(cart.filter(x=>x.pickupReady===false).map(x=>esc(x.shop)))];
        s='<div class="warn"><b>Menunggu titik jemput penjual</b><p>'+names.join(" · ")+'</p>Minta penjual menyimpan titik GPS di Toko Saya → Titik jemput toko. Keranjang Anda tetap tersimpan.</div>'+
          B("Periksa lagi",()=>api(undefined,{},v),"primary")+go("Kembali ke keranjang",isFood?"foodCart":"cart");
        break;
      }
      s=cart.map(p=>item(p,"× "+basket[p.id])).join("")+
        '<div class="box">Subtotal '+rp(total)+'<br>Ongkir Rp2.000 per 2 km per toko, dibulatkan ke atas. Minimum Rp2.000.</div>'+
        form("quote",(isFood?'<input type="hidden" name="basket" value="food"><label>Catatan untuk dapur (opsional)<textarea maxlength="240" name="kitchenNote">'+esc(checkoutDraft?.kitchenNote||"")+'</textarea></label>':"")+recipientFields(checkoutDraft,true)+
          '<label>Pembayaran<select name="method"><option value="COD">COD · Tunai saat diterima</option><option value="Transfer">Transfer manual ke rekening toko</option></select></label>'+
          '<small>Alamat dan koordinat dibagikan kepada toko dan kurir yang mengambil tugas.</small>',"Hitung ongkir","confirmOrder");
      break;
    case "confirmOrder":
      t="Periksa pesanan"; s=checkoutDetails();break;
    case "pickup":
      if(!isMerchant()||!u.shop)return show("seller");
      t="Titik jemput toko";
      s=form("pickup",pickupFields(),"Simpan titik jemput","seller");
      break;
    case "dispatch":
      if(!isMerchant()||!u.shop)return show("seller");
      t="Pengiriman & pembayaran";s=merchantSettings();break;
    case "account": case "settings": case "privacy": case "editProfile": case "security": case "sessions":
      [t,s]=accountPage(v);break;
    case "verify":
      if (!activation) return show("login");
      if (activation.pending) {
        t = "Pendaftaran tersimpan";
        s =
          '<div class="box">Menunggu verifikasi<br><b>' +
          esc(activation.email) +
          "</b></div><p class=authNotice>" +
          esc(activation.error || "OTP belum terkirim.") +
          "</p><p>Tunggu satu menit, lalu pilih Masuk untuk meminta OTP lagi.</p><p>Batas waktu " +
          esc(new Date(activation.expires).toLocaleString("id-ID")) +
          ". Setelah itu, daftar kembali.</p>" +
          go("Masuk untuk melanjutkan", "login", "primary") +
          go("Daftar dengan email lain", "register");
        break;
      }
      t = "Verifikasi email";
      s =
        (activation.practice
          ? "<p>Latihan lokal. Baca kode 6 digit di terminal untuk <b>"
          : "<p>Permintaan diterima penyedia email. Periksa kotak masuk dan spam di <b>") +
        esc(activation.email) +
        "</b>. Kode berlaku 10 menit.</p>" +
        form(
          "verify",
          '<label>Kode OTP<input required name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="000000"></label>',
          "Aktifkan akun",
          "home",
        ) +
        B(
          "Kirim ulang kode",
          async () => {
            activation.retryAt = Date.now() + 60000;
            updateCountdown();
            await api("resend");
          },
          "resendCode",
        ) +
        "<p><small>Tunggu 60 detik sebelum meminta kode baru. Gunakan kode terbaru.</small></p>" +
        go("Ganti email", "register");
      break;
    case "login":
    case "register":
      t = v === "login" ? "Masuk" : "Daftar akun";
      {
        const registering = v === "register";
        const category = registering ? rolePicker() : "";
        const googleButton = providers.googleId
          ? '<div id="googleButton" class="googleButton">' +
            (registering
              ? "Pilih jenis akun untuk memakai Google."
              : "Memuat Google…") +
            "</div>"
          : "";
        const unavailable = registering && !providers.email;
        const fields =
          (registering ? field("name", "Nama lengkap") : "") +
          field("email", "Email", "email") +
          (registering
            ? String.raw`<label>Kata sandi (6–128 karakter)<input required type="password" name="password" autocomplete="new-password" minlength="6" maxlength="128" pattern="(?=.*\p{Lu})(?=.*\p{Ll})(?=.*[0-9])(?=.*[\p{P}\p{S}]).{6,}" aria-describedby="passHint"></label><small id="passHint">Gunakan huruf besar, huruf kecil, angka, dan simbol.</small>`
            : field("password", "Kata sandi", "password"));
        const intro =
          registering && providers.practice
            ? '<p class="box">Latihan lokal. Gunakan email @example.test dan lihat OTP di terminal. Data hilang saat server berhenti.</p>'
              : unavailable
                ? '<div class="authNotice">Pendaftaran dapat disimpan selama 24 jam. Aktivasi menunggu layanan pengiriman email.' +
                  (providers.googleId
                    ? " Atau gunakan Google untuk langsung memverifikasi akun."
                    : "") +
                  "</div>"
                : "";
        s = form(
          v,
          category +
            googleButton +
            intro +
            (googleButton && !unavailable
              ? '<p class="separator">atau gunakan email</p>'
              : "") +
            fields,
          registering
            ? unavailable
              ? "Simpan pendaftaran"
              : "Kirim kode OTP"
            : t,
          "home",
        );
      }
      break;
    case "address":
      t = "Alamat penerima";
      s = (u.shop?pickupStatus()+"<p>Alamat di bawah digunakan saat Anda berbelanja.</p>":"")+form(
        "address",
        recipientFields(null,false),
        "Simpan",
        "home",
      );
      break;
    case "hours":
      if(!isKitchen()||!u.shop)return show("home");
      t="Jam buka dapur";s=hoursEditor();break;
    case "lane":
      if(!isKitchen())return show("home");
      t=lanes[k];s=orderList(kitchenOrders(k));break;
    case "seller":
      if (!isMerchant()) {
        t = "Akses penjual";
        s = "<p>Masuk dengan akun Penjual untuk membuka toko dan menambahkan produk.</p>";
        break;
      }
      t = esc(u.shop || (isKitchen()?"Daftarkan dapur":"Mulai Berjualan"));
      if (!u.shop) {
        s = form("shop", field("shop", isKitchen()?"Nama dapur":"Nama toko"), "Simpan nama", (isKitchen()||u.goodsOnly)?"dispatch":"seller");
        break;
      }
      {
        const mine = products.filter(x => !x.deleted && x.owner === id).reverse();
        const sales = orders.filter(x => x.owner === id && x.times.length === 6)
          .reduce((n,x) => n + x.total - (x.fee||0), 0);
        s = go("Laporan penjualan","earnings","soft")+`<div class="inventory">
          <div class="invSales"><div>Penjualan selesai<strong>${rp(sales)}</strong></div>
          ${go("Pesanan toko · "+orders.filter(x=>x.owner===id&&!x.cancel&&x.times.length<6).length, "orders")}</div>
          ${pickupStatus()}
          ${go("Pengiriman & pembayaran","dispatch","stockBtn")}
          ${isKitchen()||u.goodsOnly?"":kitchenTools()}
          ${needsSetup()?"":verificationGate()||(isKitchen()?go("+ Tambah menu","newDish","primary"):go("+ Tambah Produk", "add", "primary"))}
          ${isKitchen()&&mine.length&&!needsSetup()&&(!u.review||u.review==="approved")?kitchenNotice():""}
          <h3>${isKitchen()?"Menu dan porsi":"Produk dan stok"} <small>${mine.length}</small></h3>
          ${mine.map(x => `<article class="invCard">
            <div class="invDetails">
              <img src="${x.img}" alt="">
              <div><b>${esc(x.name)}</b><strong>${priceLabel(x)}</strong>
              <small>${x.food?"Pasar Food · "+esc(x.food):cats[x.cat]} · ${x.stock===0?'<b class="soldText">Stok habis</b>':"Stok "+x.stock} · Produk #${x.id}</small></div>
            </div>
            ${network ? B("Diskusi produk · "+(network.threads["product:"+x.id]?.comments.length||0),()=>show("detail",x.id),"link") : ""}
            <div class="invActions">
              ${B("Tambah stok", () => show("increase", x.id))}
              ${B("Atur total", () => show("stock", x.id))}
              ${B(I("percent")+" Atur diskon",()=>show("discount",x.id))}
              ${x.blockingOrder ? '<button type="button" disabled class="lockedDelete">'+I("lock")+" Hapus produk</button>" : B(I("trash-2")+" Hapus produk",()=>{
                if(confirm("Hapus "+x.name+" (produk #"+x.id+", stok "+x.stock+") dari katalog dan keranjang pembeli? Pesanan lama tetap tersimpan."))api("deleteProduct",{id:x.id},"seller")
              })}
            </div>
            ${x.blockingOrder ? '<div class="deleteReason">Produk masih dipesan. Tunggu semua pesanan diterima pembeli atau dibatalkan. '+B("Lihat #PK"+x.blockingOrder,()=>show("track",x.blockingOrder),"link")+'</div>' : ""}
          </article>`).join("") || (isKitchen()?"<p>Belum ada menu di dapur.</p>":"<p>Tambahkan produk pertama untuk mengatur stok.</p>")}
        </div>`;
      }
      break;
    case "increase":
      if (!providers.canIncreaseStock) { t = "Server lama masih berjalan"; s = "<p>Hentikan server lama lalu jalankan ulang npm start untuk menambah stok.</p>"; break; }
      t = "Tambah stok";
      s = "<b>" + esc(p.name) + "</b><p>Stok saat ini " + p.stock + " unit</p>" +
        (p.stock >= 999 ? "<p>Stok sudah mencapai batas 999 unit.</p>" :
        form("stock", '<input type="hidden" name="mode" value="increase"><label>Jumlah tambahan<input type="number" min="1" max="' + (999-p.stock) + '" name="stock" value="1" required></label>', "Simpan tambahan", "seller", k)) +
        go("Kembali ke toko", "seller");
      break;
    case "stock":
      t = "Atur stok";
      s = form(
        "stock",
        field("stock", "Stok (0–999)", "number", p.stock),
        "Simpan",
        "seller",
        k,
      );
      break;
    case "add":
      if (u.category !== "seller" || !u.shop) return show("seller");
      if(needsSetup())return show("dispatch");
      t = "Tambah Produk";
      s = form(
        "product",
        field("name", "Nama produk") +
          '<fieldset class="pickCat"><legend>Kategori produk</legend><div>' +
          cats.map((c,i) => `<label><input type="radio" name="cat" value="${i}" required ${cat === i ? "checked" : ""}><img alt="" src="${categoryIcon(i)}">${c}</label>`).join("") +
          "</div></fieldset>" +
          '<label>Harga (Rp)<input required type="text" inputmode="numeric" name="price" placeholder="Contoh 10.000 atau 10000"></label>' +
          '<label>Stok awal (1–999 unit)<input required type="number" name="stock" min="1" max="999"></label>' +
          field("img", "Foto JPG, PNG, WebP hingga 2 MB", "file") +
          "Deskripsi<textarea required name=desc></textarea>",
        "Terbitkan",
        "seller",
      );
      break;
    case "alerts":
      t="Notifikasi";s=notificationCenter();break;
    case "orders":
      t=u.category==="courier"?"Tugas pengiriman":isKitchen()?"Pesanan dapur":u.category==="seller"?"Pesanan toko":"Pesanan";
      s=(u.category==="buyer"?go(I("map-pin")+(u.travel?.trip?" Lacak perjalanan TravelKita":" Pesan mobil dan riwayat TravelKita"),"travel","soft"):"")+B("Perbarui",()=>api(undefined,{},v),"link")+orderList();
      break;
    case "forgot":
      t="Atur ulang kata sandi";
      s=form("forgot","<p>Kami akan mengirim tautan ke email yang terdaftar.</p>"+field("email","Email terdaftar","email",u.email||""),"Kirim tautan","sent");
      break;
    case "sent":
      t="Periksa email Anda";
      s="<p>Jika email terdaftar dan akun sudah aktif, tautan akan dikirim. Gunakan tautan terbaru dalam 15 menit. Periksa juga folder spam.</p>"+B("Kembali",panels.back,"link");
      break;
    case "reset":
      t="Kata sandi baru";
      s=form("reset",'<p>Gunakan 6–128 karakter dengan huruf besar, huruf kecil, angka, dan simbol.</p>'+
        '<label>Kata sandi baru<input required type="password" name="password" minlength="6" maxlength="128" autocomplete="new-password"></label>'+
        '<label>Ulangi kata sandi<input required type="password" name="confirm" maxlength="128" autocomplete="new-password"></label>',"Simpan kata sandi","login")+go("Minta tautan baru","forgot","link");
      break;
    case "stores":case "drivers":
      t=v==="stores"?"Chat dengan toko":"Chat dengan kurir";
      s=chatContacts(v);
      break;
    case "support":
      t="Bantuan PasarKita";
      s=supportChat(k);
      break;
    case "inbox":
      t="Chat";s=inbox();break;
    case "orderChat":
      if(!o)return show("inbox");
      t="Chat #PK"+o.id;s=orderChat(o);break;
    case "track":
      if (!o) return show("orders");
      t = "Pesanan #PK" + k;
      let n = o.times.length;
      s = B(I("message-circle")+" Chat pesanan",()=>show("orderChat",k),"stockBtn")+liveCard(o)+trackInfo(o)+arrivalUI(o)+handoffUI(o)+
        o.items.map((i) => item({...i,img:products[i.id]?.img||"/photos/"+i.id}, "× " + i.qty)).join("") +
        "<h3>Riwayat pengiriman</h3>" +
        o.times
          .map(
            (time, i) =>
              "<p>● " +
              (o.food&&i===1?"Sedang dimasak":statusList[i]) +
              " · <small>" +
              new Date(time).toLocaleString("id-ID") +
              "</small></p>" +
              (i===5&&o.handoff?"<p>● Selesai diantar · <small>"+when(o.handoff.time)+"</small></p>":""),
          )
          .reverse()
          .join("");
      if (
        !o.cancel &&
        n < 6 &&
        (o.method==="COD"||o.payment==="paid") &&
        (n <= 2 ? id === o.owner : n <= 4 ? id === o.courier : id === o.buyer && o.handoff)
      )
        s += o.food&&n===1
          ? form("step",'<input type="hidden" name="n" value="1"><label>Waktu memasak (menit)<input type="number" name="prep" min="1" max="180" required value="'+o.prep+'"></label>', "Terima & mulai masak","track",k)
          : B(
          [
            "",
            "Kemas pesanan",
            o.food?"Makanan siap · Cari kurir":"Cari kurir",
            "Konfirmasi diambil",
            "Mulai antar",
            o.method==="COD"?"Pesanan diterima & sudah dibayar":"Pesanan diterima",
          ][n],
          () => api("step", { id: k, n }, "track", k),
          "primary",
        );
      if (!o.cancel && n === 1 && id === o.buyer && (!o.payment||["waiting","cod"].includes(o.payment)))
        s += B("Batalkan pesanan", () => api("cancel", { id: k }, "track", k));
      s += orderReviews(o)+go("Semua pesanan", "orders");
      break;
  }
  if (v === "login" && activation?.challenge)
    s += go("Lanjutkan verifikasi email", "verify", "primary");
  if (v === "login" && activation?.pending)
    s = "<p>Gunakan kata sandi saat pertama mendaftar di situs ini. Akun lokal di komputer Anda terpisah.</p>" + s;
  if (v === "login") s += go("Lupa kata sandi?","forgot","link")+go("Belum punya akun? Daftar", "register");
  if (v === "register") s += go("Sudah punya akun? Masuk", "login");
  el(
    "panel",
    '<div class="panelTop"><button type="button" aria-label="Kembali" data-handler="'+bind(panels.back)+'">'+I("arrow-left")+'</button><h2 id="panelTitle">' +
      t +
      "</h2>" +
      '<button type="button" aria-label="Tutup" data-handler="'+bind(panels.close)+'">'+I("x")+'</button>' +
      "</div>" +
      '<div id="orderNotice" role="status"></div>' + s +
      "<p id=error></p>",
  );
  icons();
  $("panel").showModal();
  liveMount();
  bindRoom();
  if($("devForm"))bindDeveloper();
  if($("partnerForm"))$("partnerForm").onsubmit=e=>{e.preventDefault();partnerSubmit(e.currentTarget)};
  if($("messages"))$("messages").scrollTop=$("messages").scrollHeight;
  if($("rideMap"))bindRideMap();
  if($("pinStatus"))bindRecipient();
  if(v==="pickup"||v==="dispatch"){
    bindShopAddress();
  }
  if((v==="checkout"||v==="foodCheckout")&&checkoutDraft)$("panel").querySelector("select").value=checkoutDraft.method;
  updateCountdown();
  const target = $("googleButton");
  if(target&&v!=="register")mountGoogle(target);
  $("panel").scrollTop = v==="dm"?$("panel").scrollHeight:0;
}
$("panel").onclick = (e) => {
  if (
    e.target === $("panel") &&
    e.target.getBoundingClientRect().left > e.clientX
  )
    panels.close();
};
function updateCountdown() {
  const btn = document.querySelector("#panel .resendCode");
  if (!btn || !activation) return;
  const seconds = Math.ceil((activation.retryAt - Date.now()) / 1000);
  btn.disabled = seconds > 0;
  btn.textContent =
    seconds > 0
      ? "Kirim ulang dalam " + seconds + " detik"
      : "Kirim ulang kode";
}
setInterval(updateCountdown, 1000);
const callbacks = new Map();
let seq = 0;
function bind(fn) {
  const n = String(++seq);
  callbacks.set(n, fn);
  return n;
}
new MutationObserver(() => {
  const active = new Set(
    Array.from(
      document.querySelectorAll("[data-handler]"),
      (x) => x.dataset.handler,
    ),
  );
  for (const k of callbacks.keys()) if (!active.has(k)) callbacks.delete(k);
}).observe(document.body, { subtree: true, childList: true });
document.addEventListener("click", (e) => {
  let node = e.target.closest(
    "[data-handler],[data-view],[data-detail],[data-fav]",
  );
  if (!node) return;
  const d = node.dataset;
  if (d.handler) callbacks.get(d.handler)?.();
  else if (d.view) show(d.view);
  else if (d.fav) api("fav", { id: +d.fav });
  else show("detail", +d.detail);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.matches("article.card")) e.target.click();
});
document.addEventListener("change", (e) => {
  if (e.target.matches("#results select")) {
    sort = e.target.value;
    render();
  }
});
document.addEventListener("submit", (e) => {
  e.preventDefault();
  let f = e.target,
    d = f.dataset;
  if (f.matches(".search")) browse(-1, f.elements.q.value);
  else if (d.action)
    submitForm(e, d.action, d.dest, d.key ? +d.key : undefined);
});
let network, openedLink=false;
function cardSummary(i){
  const t=network?.threads["product:"+i];
  if(!t)return "";
  const stars=t.ratings.length ? "★ "+(t.ratings.reduce((sum,r)=>sum+r.stars,0)/t.ratings.length).toFixed(1)+" · " : "";
  return '<br><small>'+stars+t.likes+" suka · "+t.comments.length+" komentar</small>";
}
const nick=i=>esc(network.people[i]?.name || "Pengguna");
const when=t=>new Date(t).toLocaleString("id-ID",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
function socialFace(i){
  const url=network.people[i]?.avatar;
  return '<span class="socialFace" aria-hidden="true">'+I("user")+
    (url?'<img loading="lazy" alt="" src="'+esc(url)+'">':"")+'</span>';
}
document.addEventListener("error",event=>{
  if(event.target.matches?.(".socialFace > img"))event.target.remove();
},true);
function person(i,time){
  const label=socialFace(i)+'<span>'+nick(i)+(time==null?"":'<small>'+when(time)+'</small>')+'</span>';
  return network.people[i]?B(label,()=>show("profile",i),"nick socialAuthor"):
    '<span class="nick socialAuthor">'+label+'</span>';
}
const relation=i=>network.friends.find(f=>f.from===i||f.to===i);
const navSocial=()=>'<div class="socialRow">'+go(I("messages-square")+"Ruang Pasar","feed")+go(I("users")+"Teman","friends")+B("Profil saya",()=>show("profile",id))+"</div>";
function connect(i){
  if(id===i||id===null)return "";
  const f=relation(i);
  const request=(label,op)=>B(label,()=>api("social",{op,peer:i},view,key));
  if(!f&&network.people[i]?.invites===false)return "";
  if(!f)return request("+ Tambah teman","invite");
  if(!f.accepted)return f.from===id?request("Batalkan permintaan","remove"):request("Terima","accept")+request("Tolak","remove");
  return B(I("send")+" Pesan",()=>show("dm",i))+
    (view==="profile"?B("Hapus teman",()=>{if(confirm("Hapus pertemanan ini?"))api("social",{peer:i,op:"remove"},view,key)}):"");
}
async function shareSocial(target){
  const url=location.origin+"/?buka="+target;
  try{
    if(navigator.share)await navigator.share({title:"PasarKita",url});
    else {await navigator.clipboard.writeText(url);alert("Tautan disalin");}
  }catch(e){if(e.name!=="AbortError")prompt("Salin tautan",url);}
}
function conversation(kind,i,full=true){
  const target=kind+":"+i, dest=kind==="product"?"detail":"post";
  const {comments,likes,liked,ratings}=network.threads[target]||{comments:[],likes:0,ratings:[]};
  const hidden='<input type="hidden" name="target" value="'+target+'">';
  const write=(op,extra,label)=>form("social",hidden+'<input type="hidden" name="op" value="'+op+'">'+extra+
    '<textarea required name="text" rows="2" maxlength="'+(op==="rate"?300:500)+'" placeholder="'+(op==="rate"?"Ceritakan pengalaman Anda":"Tulis komentar atau pertanyaan…")+'"></textarea>',label,dest,i);
  let html='<div class="socialRow">'+
    B(I("heart")+" "+(liked?"Disukai":"Suka")+" "+likes,()=>api("social",{op:"like",target},view,key),liked?"liked":"")+
    B(I("message-circle")+" "+comments.length+" komentar",()=>{if(full)$("discussion").scrollIntoView();else show(dest,i)})+
    B(I("share-2")+" Bagikan",()=>shareSocial(target))+"</div>";
  if(!full)return html;
  if(kind==="product"){
    const avg=ratings.length?(ratings.reduce((n,r)=>n+r.stars,0)/ratings.length).toFixed(1)+" / 5":"Belum ada nilai";
    html+='<details class="reviews"><summary>★ '+avg+" · "+ratings.length+" ulasan</summary>"+
      ratings.map(r=>'<p>'+person(r.author)+' <span class="gold">'+"★".repeat(r.stars)+'</span><br>'+esc(r.text)+'</p>').join("")+"</details>";
    if(orders.some(o=>!o.offer&&o.buyer===id&&!o.cancel&&o.times.length===6&&o.items.some(x=>x.id===i))){
      html+='<details class="reviews"><summary>'+ (ratings.some(r=>r.author===id)?"Ubah ulasan":"Beri ulasan")+"</summary>"+
        write("rate",'<label>Nilai produk<select required name="stars"><option value="">Pilih bintang</option>'+[5,4,3,2,1].map(n=>'<option value="'+n+'">'+"★".repeat(n)+" · "+n+"</option>").join("")+"</select></label>","Simpan ulasan")+"</details>";
    }
  }
  html+='<section id="discussion"><h3>Diskusi · '+comments.length+'</h3>'+B("Muat ulang",()=>api(undefined,{},dest,i),"link");
  if(id!==null)html+=write("comment",'<div id="replyLabel"></div>',"Kirim komentar");
  else html+=go("Masuk untuk ikut diskusi","login","primary");
  for(let j=comments.length-1;j>=0;j--){
    const c=comments[j],parent=comments[c.parent];
    html+='<div class="bubble">'+person(c.author,c.time)+(kind==="product"&&c.author===products[i].owner?" · Penjual":"")+
      (parent?'<blockquote>'+nick(parent.author)+" · "+esc(parent.text.slice(0,95))+"</blockquote>":"")+
      '<p>'+esc(c.text)+'</p>'+(id===null?"":B("Balas",()=>{
        el("replyLabel",'Membalas '+nick(c.author)+' <input type="hidden" name="parent" value="'+j+'">'+B("Batal",()=>el("replyLabel","")));
        $("discussion").querySelector("textarea").focus();
      },"link"))+"</div>";
  }
  return html+"</section>";
}
function momentCard(x,i,full=false){
  const src="/moments/"+x.key;
  return '<article class="moment">'+person(x.author,x.time)+
    (x.video?'<video controls playsinline preload="metadata" src="'+src+'"></video>':'<img loading="lazy" alt="Foto unggahan" src="'+src+'">')+
    '<p>'+esc(x.caption)+'</p>'+conversation("post",i,full)+
    '<div class="momentTools">'+reportButton("post",i)+(x.author===id?B("Hapus unggahan",()=>{if(confirm("Hapus unggahan dan komentarnya?"))api("social",{op:"delete",target:"post:"+i},"feed")}):"")+"</div></article>";
}
function socialScreen(v,k){
  const personRow=i=>'<div class="personRow">'+person(i)+connect(i)+'</div>';
  const peer=network.people[k];
  let html=navSocial(),title="Ruang Pasar";
  if(v==="post")return ["Unggahan",html+momentCard(network.posts[k],k,true)];
  if(v==="friends"){
    const ids=network.people.map((p,i)=>p&&i!==id?i:null).filter(i=>i!==null);
    const group=(name,list)=>list.length?"<h3>"+name+"</h3>"+list.map(personRow).join(""):"";
    return ["Teman",html+B("Perbarui daftar",()=>api(undefined,{},"friends"),"link")+
      group("Permintaan masuk",ids.filter(i=>relation(i)?.to===id&&!relation(i).accepted))+
      group("Teman saya",ids.filter(i=>relation(i)?.accepted))+
      group("Permintaan terkirim",ids.filter(i=>relation(i)?.from===id&&!relation(i).accepted))+
      group("Kenalan baru",ids.filter(i=>!relation(i)))+(ids.length?"":"<p>Belum ada pengguna lain.</p>")];
  }
  if(v==="dm"){
    return ["Pesan · "+nick(k),roomView(k)];
  }
  if(v==="profile"){
    title=nick(k);
    html+='<div class="personRow socialProfile">'+socialFace(k)+esc(peer.shop||({buyer:"Pembeli",seller:"Penjual",food:"PasarFood",courier:"Kurir",travelDriver:"Driver TravelKita"}[peer.category]||"Anggota"))+connect(k)+'</div>';
    html+=products.filter(p=>!p.deleted&&p.owner===k).map(p=>item(p,B("Lihat produk",()=>show("detail",p.id)))).join("");
  }
  if(v==="feed"||k===id)html+='<details class="publish"><summary>＋ Unggah foto atau video</summary>'+
    form("social",'<input type="hidden" name="op" value="publish"><label>Foto hingga 5 MB atau MP4 maksimal 30 detik dan 10 MB<input type="file" required name="media" accept="image/jpeg,image/webp,image/png,video/mp4"></label><textarea name="caption" maxlength="500" placeholder="Apa cerita pasar hari ini?"></textarea><small>Unggahan beserta nama Anda dapat dilihat publik.</small>',"Terbitkan unggahan",v,k)+"</details>";
  html+=B("Muat terbaru",()=>api(undefined,{},v,k),"link");
  return [title,html+(network.posts.map((x,i)=>!x.deleted&&(v==="feed"||x.author===k)?momentCard(x,i):"").reverse().join("")||"<p>Belum ada unggahan.</p>")];
}

let resetToken=location.hash.match(/^#reset=([a-f0-9]{64})$/)?.[1];
if(resetToken)history.replaceState(null,"",location.pathname);
init();
setInterval(refreshOrders, 8000);
document.addEventListener("visibilitychange",refreshOrders);
