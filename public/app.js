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
            const category = $("panel").querySelector("[name=category]")?.value;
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
    "Makanan",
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
    "Pesanan masuk",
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
      '" src=c' +
      i +
      ".png>" +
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
    "<div class=tag> PASARKITA </div><h1>Belanja Lokal,<br><span>Jualan Mudah.</span></h1><p>Temukan produk dari usaha lokal.</p>" +
      go("Mulai Berjualan " + I("arrow-right"), "seller", "primary"),
  );
  el(
    "cats",
    cats.slice(0, 8).map(category).join("") +
      go(
        '<img alt="" style="background:#eff4f2" src=c8.png>Semua',
        "cats",
        "category",
      ),
  );
  el(
    "mobile",
    [
      ["house", "Beranda", "home"],
      ["layout-grid", "Kategori", "cats"],
      ["shopping-cart", "Keranjang", "cart"],
      ["package", "Pesanan", "orders"],
      ["user", "Akun", "account"],
    ]
      .map(([i, l, v]) => go(I(i) + l, v))
      .join(""),
  );
  api();
}
let activation = JSON.parse(sessionStorage.getItem("activation") || "null");
async function api(action, data = {}, dest, k) {
  if (
    action &&
    id === null &&
    !["google", "register", "login", "verify", "resend"].includes(action)
  )
    return show("login");
  if (["verify", "resend"].includes(action))
    data.challenge = activation?.challenge;
  if (action === "checkout") data.cart = JSON.stringify(u.cart);
  try {
    let r = await fetch("/api", {
        method: "POST",
        headers: { "X-Pasar": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, action }),
      }),
      d = await r.json();
    if (r.status === 401) {
      location.reload();
      return;
    }
    if (!r.ok) throw Error(d.error || "Gagal memproses data");
    if (d.challenge) d.retryAt = Date.now() + 60000;
    if (d.pending || d.challenge) {
      activation = d;
      sessionStorage.setItem("activation", JSON.stringify(d));
      return show("verify");
    }
    ({ u, id, products, orders, providers } = d);
    network=d.community;
    providers.canIncreaseStock = d.canIncreaseStock;
    if (id !== null || action === "logout") {
      activation = null;
      sessionStorage.removeItem("activation");
    }
    if (action === "verify" || action === "google") {
      dest = u.category === "seller" && !u.shop ? "seller" : "home";
      note("Email terverifikasi. Akun Anda aktif.");
    }
    if (
      ["login", "verify", "google"].includes(action) &&
      u.category === "courier"
    )
      dest = "account";
    document.body.classList.toggle("signedOut", !!appMode && id === null);
    document.body.classList.remove("loading");
    render();
    if (providers.practice && !$("practiceFlag")) {
      const flag = document.createElement("div");
      flag.id = "practiceFlag";
      flag.textContent = "Latihan lokal · OTP di terminal · Data sementara";
      flag.style = "background:#fff0bd;text-align:center;padding:8px";
      document.body.prepend(flag);
    }
    if (dest) show(dest, k);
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
    if ($("panel").open) $("error").textContent = e.message;
    else note(e.message);
  }
}
function note(s) {
  $("toast").textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => el("toast", ""), 2700);
}
function render() {
  el("community", id!==null && network ? navSocial() : go(I("users")+" Ruang Pasar","feed","link"));
  let count = Object.values(u.cart).reduce((a, b) => a + b, 0);
  el(
    "head",
    `<div class=bar><button id=logo data-view="home"><img alt="" width=36 style="border-radius:10px" src="PasarKita-512.png">PasarKita</button>
<form class=search><input name=q type=search placeholder="Cari produk, kategori, atau toko..." value="${esc(filter)}"><button aria-label=Cari>${I("search")}</button></form>
<button aria-label=Favorit data-view="fav">${I("heart")}</button><button aria-label=Notifikasi data-view="alerts">${I("bell")}${orders.some((o) => !o.cancel && o.times.length < 6) ? "<span class=badge>!</span>" : ""}</button><button aria-label=Keranjang data-view="cart">${I("shopping-cart")}${count ? "<span class=badge>" + count + "</span>" : ""}</button>
${id === null ? go("Masuk", "login", "primary") : go("<b>" + esc(u.name.slice(0, 1).toUpperCase()) + "</b><span>" + esc(u.name.split(" ")[0].slice(0, 12)) + "</span>" + I("chevron-down"), "account", "avatar")}</div>
<div class="flex sub">${go(I("map-pin") + "Kirim ke <b>" + esc(u.address.slice(0, 22) || "Pilih alamat") + "</b>" + I("chevron-down"), "address")}${go(I("package") + "Pesanan Saya", "orders", "push")}${go(I("store") + (u.shop ? "Toko Saya" : "Mulai Berjualan"), "seller")}</div>`,
  );
  el("sellerTools", u.category !== "seller" ? "" :
    '<div class="storeBar"><div><small>Pusat Penjual</small><br><b>' + esc(u.shop || "Buka toko untuk mulai menjual") + '</b></div>' +
    (u.shop ? go("+ Tambah Produk", "add", "primary") + go("Kelola stok", "seller", "stockBtn")
      : go("Buka toko", "seller", "primary")) + '</div>');
  let list = products.filter(
    (p) =>
      (cat === -2 ? p.off : cat < 0 || p.cat === cat) &&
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
          `<article class=card tabindex=0 data-detail="${p.id}"><img class=photo src="${p.img}" alt="${esc(p.name)}">${p.off ? "<span class=discount>-" + p.off + "%</span>" : ""}<button aria-label=Favorit class="heart ${u.fav.includes(p.id) ? "liked" : ""}" data-fav="${p.id}">${I("heart")}</button><div class=info>${esc(p.name)}<div class=price>${rp(p.price)}</div>${p.off ? "<del>" + rp(Math.round(p.price / (1 - p.off / 100))) + "</del><br>" : ""}<small>${esc(p.shop)} · Stok ${p.stock}</small>${cardSummary(p.id)}</div></article>`,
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
  if(a==="social"){
    for(const n of ["parent","peer","stars"])if(n in data)data[n]=Number(data[n]);
    if(data.media){
      if(data.media.size>(data.media.type==="video/mp4"?10000000:5000000))return el("error","Ukuran media terlalu besar.");
      const file=data.media.type==="video/mp4"?data.media:await shrink(data.media,1440);
      if(!file)return el("error","Foto tidak valid.");
      data.media=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>resolve("");reader.readAsDataURL(file)});
    }
  }
  if (data.img) {
    if (data.img.size > 2000000) return el("error", "Maksimal 2 MB");
    data.img = await shrink(data.img, 1200);
    if (!data.img) return el("error", "Foto tidak valid.");
    data.img = await new Promise((resolve) => {
      let r = new FileReader();
      r.onload = () => resolve(r.result);
      r.readAsDataURL(data.img);
    });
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
  if (
    id === null &&
    !["detail", "post", "cats", "home", "login", "register", "verify"].includes(v)
  )
    v = "login";
  view = v;
  key = k;
  let t = "",
    s = "",
    p = products[k],
    o = orders.find((x) => x.id === k),
    cart = Object.keys(u.cart).map((x) => products[x]),
    total = cart.reduce((n, p) => n + p.price * u.cart[p.id], 0);
  switch (v) {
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
              B("Lihat", () => show("detail", i)),
            ),
          )
          .join("") || empty;
      break;
    case "profile": case "friends": case "feed": case "post": case "dm":
      if(!network){t="Ruang Pasar";s="Jalankan ulang server versi 1.2.0.";break;}
      [t,s]=socialScreen(v,k);
      break;
    case "detail":
      t = "Detail Produk";
      s =
        `<img class=detail src="${p.img}"><h3>${esc(p.name)}</h3><div class=price>${rp(p.price)}</div><p>${esc(p.shop)} · ${cats[p.cat]} · Stok ${p.stock}</p><p>${esc(p.desc || "")}</p>` +
        B(
          I("heart") +
            (u.fav.includes(k) ? "Hapus dari favorit" : "Simpan favorit"),
          () => api("fav", { id: k }, "detail", k),
        ) +
        (p.owner === id
          ? go("Kelola produk", "seller", "primary")
          : p.stock
            ? B(
                "Tambah ke Keranjang",
                () => api("cart", { id: k, delta: 1 }, "cart"),
                "primary",
              )
            : " Stok habis");
      if(network)s+='<div class="personRow">Penjual '+person(p.owner)+connect(p.owner)+'</div>'+conversation("product",k);
      break;
    case "cart":
      t = "Keranjang";
      s = cart.length
        ? cart
            .map((p) =>
              item(
                p,
                B("−", () => api("cart", { id: p.id, delta: -1 }, "cart")) +
                  u.cart[p.id] +
                  B("+", () => api("cart", { id: p.id, delta: 1 }, "cart")),
              ),
            )
            .join("") +
          go("Checkout · " + rp(total), "checkout", "primary") +
          B("Lanjut belanja", () => $("panel").close())
        : "Keranjang masih kosong";
      break;
    case "checkout":
      t = "Checkout";
      s =
        cart.map((p) => item(p, "× " + u.cart[p.id])).join("") +
        "<div class=box>Kurir toko · Gratis ongkir<br>Total <b>" +
        rp(total) +
        "</b></div>" +
        form(
          "checkout",
          field("address", "Nama penerima & alamat", "text", u.address) +
            "Pembayaran<select name=method><option>COD</option></select>Bayar langsung kepada penjual saat barang diterima. Alamat dibagikan dengan toko terkait.",
          "Buat Pesanan",
          "orders",
        );
      break;
    case "account":
      t = esc(u.name);
      s =
        "<div class=box>" +
        esc(u.email) +
        " · " +
        ({ buyer: "Pembeli", seller: "Penjual", courier: "Kurir" }[
          u.category
        ] || "Pengguna") +
        " · Terverifikasi" +
        "</div>" +
        (u.category === "courier"
          ? "<p>Akun kurir aktif. Penugasan pengiriman belum tersedia.</p>"
          : "") +
        (network?navSocial():"")+go("Pesanan", "orders", "primary") +
        (u.category === "seller" ? go("Kelola toko", "seller") + " · " : "") +
        go("Alamat", "address") +
        "<hr>" +
        B("Keluar", () => api("logout", {}, "home"));
      break;
    case "verify":
      if (!activation) return show("login");
      if (activation.pending) {
        t = "Pendaftaran tersimpan";
        s =
          '<div class="box">Menunggu verifikasi<br><b>' +
          esc(activation.email) +
          "</b></div><p class=authNotice>" +
          esc(activation.error || "OTP belum terkirim.") +
          "</p><p>Setelah masalah pengiriman diatasi, masuk kembali untuk meminta OTP.</p><p>Batas waktu " +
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
        const category = registering
          ? '<label>Jenis akun<select required name="category"><option value="">Pilih jenis akun</option><option value="buyer">Pembeli</option><option value="seller">Penjual</option><option value="courier">Kurir</option></select></label>'
          : "";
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
            : registering && providers.sandbox
              ? '<p class="authNotice">Pengirim uji Resend hanya menjangkau email pemilik akun Resend.</p>'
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
      t = "Alamat pengiriman";
      s = form(
        "address",
        field("address", "Alamat", "text", u.address),
        "Simpan",
        "home",
      );
      break;
    case "seller":
      if (u.category !== "seller") {
        t = "Akses penjual";
        s = "<p>Masuk dengan akun Penjual untuk membuka toko dan menambahkan produk.</p>";
        break;
      }
      t = esc(u.shop || "Mulai Berjualan");
      if (!u.shop) {
        s = form("shop", field("shop", "Nama toko"), "Buka Toko", "seller");
        break;
      }
      {
        const mine = products.filter(x => x.owner === id).reverse();
        const sales = orders.filter(x => x.owner === id && x.times.length === 6)
          .reduce((n,x) => n + x.total, 0);
        s = `<div class="inventory">
          <div class="invSales"><div>Penjualan selesai<strong>${rp(sales)}</strong></div>
          ${go("Pesanan toko", "orders")}</div>
          ${go("+ Tambah Produk", "add", "primary")}
          <h3>Produk dan stok <small>${mine.length}</small></h3>
          ${mine.map(x => `<article class="invCard">
            <div class="invDetails">
              <img src="${x.img}" alt="">
              <div><b>${esc(x.name)}</b><strong>${rp(x.price)}</strong>
              <small>${cats[x.cat]} · Stok ${x.stock}</small></div>
            </div>
            ${network ? B("Diskusi produk · "+(network.threads["product:"+x.id]?.comments.length||0),()=>show("detail",x.id),"link") : ""}
            <div class="invActions">
              ${B("Tambah stok", () => show("increase", x.id))}
              ${B("Atur total", () => show("stock", x.id))}
            </div>
          </article>`).join("") || "<p>Tambahkan produk pertama untuk mengatur stok.</p>"}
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
      t = "Tambah Produk";
      s = form(
        "product",
        field("name", "Nama produk") +
          '<fieldset class="pickCat"><legend>Kategori produk</legend><div>' +
          cats.map((c,i) => `<label><input type="radio" name="cat" value="${i}" required ${cat === i ? "checked" : ""}><img alt="" src="c${i}.png">${c}</label>`).join("") +
          "</div></fieldset>" +
          field("price", "Harga (Rp)", "number") +
          '<label>Stok awal (1–999 unit)<input required type="number" name="stock" min="1" max="999"></label>' +
          field("img", "Foto JPG, PNG, WebP hingga 2 MB", "file") +
          "Deskripsi<textarea required name=desc></textarea>",
        "Terbitkan",
        "seller",
      );
      break;
    case "alerts":
    case "orders":
      t = v === "alerts" ? "Notifikasi" : "Pesanan";
      s =
        orders
          .map(
            (x) =>
              "<div class=box>#PK" +
              x.id +
              " · " +
              state(x) +
              "<br>" +
              esc(x.items[0].name) +
              " · " +
              rp(x.total) +
              "<br>" +
              B("Lacak & lihat detail →", () => show("track", x.id)) +
              "</div>",
          )
          .join("") || empty;
      break;
    case "track":
      if (!o) return show("orders");
      t = "Pesanan #PK" + k;
      let n = o.times.length;
      s =
        "<div class=box><b>" +
        state(o) +
        "</b><br>Kurir toko · " +
        esc(o.address) +
        "<br>" +
        o.method +
        " · " +
        rp(o.total) +
        "</div>" +
        (o.cancel ? "" : route(n)) +
        o.items.map((i) => item(products[i.id], "× " + i.qty)).join("") +
        "<h3>Riwayat pengiriman</h3>" +
        o.times
          .map(
            (time, i) =>
              "<p>● " +
              statusList[i] +
              " · <small>" +
              new Date(time).toLocaleString("id-ID") +
              "</small></p>",
          )
          .reverse()
          .join("");
      if (
        !o.cancel &&
        n < 6 &&
        (n <= 2 ? id === o.owner : n <= 4 ? id === o.owner : id === o.buyer)
      )
        s += B(
          [
            "",
            "Kemas pesanan",
            "Siap dijemput",
            "Konfirmasi diambil",
            "Mulai antar",
            "Konfirmasi diterima",
          ][n],
          () => api("step", { id: k, n }, "track", k),
          "primary",
        );
      if (!o.cancel && n === 1 && id === o.buyer)
        s += B("Batalkan pesanan", () => api("cancel", { id: k }, "track", k));
      if(n===6 && !o.cancel && o.buyer===id && network)
        s+=o.items.map(x=>B("★ Nilai produk · "+esc(x.name),()=>show("detail",x.id),"link")).join("<br>");
      if (n === 6)
        s += o.review
          ? "<p>Ulasan · " + esc(o.review) + "</p>"
          : id === o.buyer
            ? form(
                "review",
                field("review", "Ulasan pesanan untuk toko"),
                "Kirim ulasan",
                "track",
                k,
              )
            : "";
      s +=
        "<h3>Chat pesanan</h3>" +
        o.messages
          .map((m) => "<p>" + esc(m.name) + " · " + esc(m.text) + "</p>")
          .join("") +
        form("chat", field("text", "Pesan"), "Kirim", "track", k) +
        go("Semua pesanan", "orders");
      break;
  }
  if (v === "login" && activation?.challenge)
    s += go("Lanjutkan verifikasi email", "verify", "primary");
  if (v === "login" && activation?.pending)
    s = "<p>Gunakan data pendaftaran untuk melanjutkan verifikasi.</p>" + s;
  if (v === "login") s += go("Belum punya akun? Daftar", "register");
  if (v === "register") s += go("Sudah punya akun? Masuk", "login");
  el(
    "panel",
    "<div class=row><h2>" +
      t +
      "</h2>" +
      B(I("x"), () => $("panel").close(), "push") +
      "</div>" +
      s +
      "<p id=error></p>",
  );
  icons();
  $("panel").showModal();
  updateCountdown();
  const target = $("googleButton");
  if (target) {
    const selector = $("panel").querySelector("[name=category]");
    if (selector)
      selector.onchange = () => {
        if (selector.value) mountGoogle(target);
        else target.textContent = "Pilih jenis akun terlebih dahulu.";
      };
    else mountGoogle(target);
  }
  $("panel").scrollTop = v==="dm"?$("panel").scrollHeight:0;
}
$("panel").onclick = (e) => {
  if (
    e.target === $("panel") &&
    e.target.getBoundingClientRect().left > e.clientX
  )
    $("panel").close();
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
const person=i=>B(nick(i),()=>show("profile",i),"nick");
const relation=i=>network.friends.find(f=>f.from===i||f.to===i);
const navSocial=()=>'<div class="socialRow">'+go(I("messages-square")+"Ruang Pasar","feed")+go(I("users")+"Teman","friends")+B("Profil saya",()=>show("profile",id))+"</div>";
function connect(i){
  if(id===i||id===null)return "";
  const f=relation(i);
  const request=(label,op)=>B(label,()=>api("social",{op,peer:i},view,key));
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
    if(orders.some(o=>o.buyer===id&&!o.cancel&&o.times.length===6&&o.items.some(x=>x.id===i))){
      html+='<details class="reviews"><summary>'+ (ratings.some(r=>r.author===id)?"Ubah ulasan":"Beri ulasan")+"</summary>"+
        write("rate",'<label>Nilai produk<select required name="stars"><option value="">Pilih bintang</option>'+[5,4,3,2,1].map(n=>'<option value="'+n+'">'+"★".repeat(n)+" · "+n+"</option>").join("")+"</select></label>","Simpan ulasan")+"</details>";
    }
  }
  html+='<section id="discussion"><h3>Diskusi · '+comments.length+'</h3>'+B("Muat ulang",()=>api(undefined,{},dest,i),"link");
  if(id!==null)html+=write("comment",'<div id="replyLabel"></div>',"Kirim komentar");
  else html+=go("Masuk untuk ikut diskusi","login","primary");
  for(let j=comments.length-1;j>=0;j--){
    const c=comments[j],parent=comments[c.parent];
    html+='<div class="bubble">'+person(c.author)+(kind==="product"&&c.author===products[i].owner?" · Penjual":"")+' <small>'+when(c.time)+'</small>'+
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
  return '<article class="moment">'+person(x.author)+' <small>'+when(x.time)+'</small>'+
    (x.video?'<video controls playsinline preload="metadata" src="'+src+'"></video>':'<img loading="lazy" alt="Foto unggahan" src="'+src+'">')+
    '<p>'+esc(x.caption)+'</p>'+conversation("post",i,full)+
    (x.author===id?B("Hapus unggahan",()=>{if(confirm("Hapus unggahan dan komentarnya?"))api("social",{op:"delete",target:"post:"+i},"feed")}):"")+"</article>";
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
    return ["Pesan · "+nick(k),html+B("Muat pesan baru",()=>api(undefined,{},"dm",k),"link")+
      '<div id="messages">'+network.messages.filter(m=>m.from===k||m.to===k).map(m=>'<div class="bubble '+(m.from===id?"mine":"")+'">'+esc(m.text)+'<br><small>'+when(m.time)+'</small></div>').join("")+"</div>"+
      form("social",'<input type="hidden" name="op" value="message"><input type="hidden" name="peer" value="'+k+'"><input required name="text" maxlength="500" placeholder="Pesan pribadi…">',"Kirim pesan","dm",k)];
  }
  if(v==="profile"){
    title=nick(k);
    html+='<div class="personRow">'+esc(peer.shop||({buyer:"Pembeli",seller:"Penjual",courier:"Kurir"}[peer.category]||"Anggota"))+connect(k)+'</div>';
    html+=products.filter(p=>p.owner===k).map(p=>item(p,B("Lihat produk",()=>show("detail",p.id)))).join("");
  }
  if(v==="feed"||k===id)html+='<details class="publish"><summary>＋ Unggah foto atau video</summary>'+
    form("social",'<input type="hidden" name="op" value="publish"><label>Foto hingga 5 MB atau MP4 maksimal 30 detik dan 10 MB<input type="file" required name="media" accept="image/jpeg,image/webp,image/png,video/mp4"></label><textarea name="caption" maxlength="500" placeholder="Apa cerita pasar hari ini?"></textarea><small>Unggahan beserta nama Anda dapat dilihat publik.</small>',"Terbitkan unggahan",v,k)+"</details>";
  html+=B("Muat terbaru",()=>api(undefined,{},v,k),"link");
  return [title,html+(network.posts.map((x,i)=>!x.deleted&&(v==="feed"||x.author===k)?momentCard(x,i):"").reverse().join("")||"<p>Belum ada unggahan.</p>")];
}

init();
function route(n) {
  let x = [0, 26, 26, 60, 122, 234, 330][n];
  return `<div class=route><svg viewBox="0 0 360 105" style="width:100%;height:auto"><path stroke="#fff" stroke-width="10" d="M0 60H360M88 0V105M214 0V105M280 0V105M0 15L360 90"/><path d="M26 60H330" stroke="#abc6b4" stroke-width="5" stroke-dasharray="7 4"/><path d="M26 60H${x}" stroke="#008955" stroke-width="5"/><circle cx="${x}" cy="60" r="11" fill="#008955" stroke="white" stroke-width="4"/><text x="10" y="93">Toko</text><text x="299" y="93">Tujuan</text><text x="${Math.min(x, 304)}" text-anchor="middle" y="35" fill="#006940" font-weight="bold">${n < 3 ? "Asal" : n < 5 ? "Kurir" : "Tiba"}</text></svg><small>Ilustrasi progres berdasarkan status · Tanpa GPS</small></div>`;
}
setInterval(async () => {
  if (
    !["orders", "alerts", "track"].includes(view) ||
    !$("panel").open ||
    document.hidden ||
    $("panel").querySelector("input:focus") ||
    Array.from($("panel").querySelectorAll("input")).some((i) => i.value)
  )
    return;
  let v = view,
    k = key;
  try {
    let d = await (
      await fetch("/api", {
        method: "POST",
        headers: { "X-Pasar": "1", "Content-Type": "application/json" },
        body: "{}",
      })
    ).json();
    if (
      v === view &&
      k === key &&
      $("panel").open &&
      d.id === id &&
      JSON.stringify(d.orders) !== JSON.stringify(orders) &&
      !$("panel").querySelector("input:focus") &&
      !Array.from($("panel").querySelectorAll("input")).some((i) => i.value)
    ) {
      orders = d.orders;
      show(v, k);
    }
  } catch {}
}, 5000);
