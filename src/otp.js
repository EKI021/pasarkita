const crypto = require("node:crypto");
const config = require("./auth-config");
module.exports = (db) => {
db.exec("CREATE TABLE IF NOT EXISTS otp(id TEXT PRIMARY KEY, email TEXT, profile TEXT, digest TEXT, expires INTEGER, tries INTEGER);CREATE TABLE IF NOT EXISTS otp_last(email TEXT PRIMARY KEY, until INTEGER);CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT)");
const key = () => {
  db.prepare("INSERT OR IGNORE INTO meta VALUES('otp',?)").run(crypto.randomBytes(32).toString("hex"));
  return Buffer.from(db.prepare("SELECT v FROM meta WHERE k='otp'").get().v, "hex");
};
const hash = (id, code) =>
  crypto.createHmac("sha256", key()).update(id + ":" + code).digest();
function fail(message, status = 400) {
  throw Object.assign(Error(message), { safe: true, status });
}
function lookup(id) {
  db.prepare("DELETE FROM otp WHERE expires<=?").run(Date.now());
  const row = typeof id === "string" && db.prepare("SELECT * FROM otp WHERE id=?").get(id);
  if (!row)
    fail("Permintaan sudah berakhir. Silakan daftar atau masuk kembali.");
  return { ...row, profile: JSON.parse(row.profile) };
}
async function send(profile, id = crypto.randomUUID()) {
  const {
    smtp,
    gmail,
    pass,
    key: RESEND_API_KEY,
    from: EMAIL_FROM,
    resend,
    providers,
  } = config();
  if (!smtp && !resend)
    fail(
      "Pengiriman email belum dikonfigurasi. Hubungi pengelola PasarKita.",
      503,
    );
  const email = profile.email;
  if (db.prepare("SELECT until FROM otp_last WHERE email=?").get(email)?.until > Date.now())
    fail("Tunggu 60 detik sebelum meminta kode baru.", 429);
  db.prepare("INSERT OR REPLACE INTO otp_last VALUES(?,?)").run(email, Date.now() + 60000);
  const code = String(crypto.randomInt(1000000)).padStart(6, "0");
  try {
    const text =
      "Kode aktivasi PasarKita Anda adalah " +
      code +
      ". Berlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun. Abaikan email ini jika Anda tidak meminta aktivasi.";
    if (smtp) {
      const transport = require("nodemailer").createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user: gmail, pass },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });
      const result = await transport.sendMail({
        from: { name: "PasarKita", address: gmail },
        to: { address: email },
        subject: "Aktivasi akun PasarKita",
        text,
      });
      if (!result.accepted?.length) throw Error();
    } else {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: "Bearer " + RESEND_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: EMAIL_FROM,
          to: [email],
          subject: "Aktivasi akun PasarKita",
          text,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.id) {
        if (response.status === 401 || /api.key/i.test(result.name || ""))
          fail(
            "Resend menolak kunci pengirim. Pengelola perlu memeriksa API key.",
            503,
          );
        if (response.status === 403 && providers.sandbox)
          fail(
            "Pengirim uji Resend hanya dapat mengirim ke alamat pemilik akun Resend. Untuk pengguna lain, aktifkan domain pengirim terverifikasi atau Gmail.",
            503,
          );
        if (response.status === 403)
          fail(
            "Resend menolak pengiriman. Periksa izin pengiriman dan verifikasi domain.",
            503,
          );
        if (response.status === 429)
          fail("Batas pengiriman Resend tercapai. Coba lagi nanti.", 503);
        if (response.status === 422)
          fail(
            "Resend menolak format email. Periksa alamat pengirim dan penerima.",
            503,
          );
        fail(
          "Resend gagal memproses email (HTTP " + response.status + ").",
          503,
        );
      }
    }
  } catch (e) {
    if (e.safe) throw e;
    if (e.code === "EAUTH")
      fail("Gmail menolak login pengirim. Periksa sandi aplikasi.", 503);
    if (e.code === "EENVELOPE") fail("Gmail menolak alamat penerima.", 503);
    if (
      e.name === "TimeoutError" ||
      e.code === "ETIMEDOUT" ||
      e.code === "ESOCKET" ||
      e.cause?.code
    )
      fail(
        "Server tidak dapat terhubung ke layanan email. Coba lagi dalam satu menit.",
        503,
      );
    fail(
      "Kode belum dapat dikirim. Periksa alamat email dan coba lagi dalam satu menit.",
      503,
    );
  }
  db.prepare("DELETE FROM otp WHERE email=?").run(email);
  db.prepare("INSERT OR REPLACE INTO otp VALUES(?,?,?,?,?,?)").run(
    id, email, JSON.stringify(profile), hash(id, code).toString("hex"), Date.now() + 600000, 5,
  );
  return {
    challenge: id,
    email,
    retryAt: Date.now() + 60000,
    expires: Date.now() + 600000,
    practice: providers.practice,
  };
}
return {
  send,
  resend: (id) => send(lookup(id).profile, id),
  verify(id, code) {
    const item = lookup(id);
    if (
      typeof code !== "string" ||
      !/^\d{6}$/.test(code) ||
      !crypto.timingSafeEqual(Buffer.from(item.digest, "hex"), hash(id, code))
    ) {
      const tries = item.tries - 1;
      if (tries <= 0) {
        db.prepare("DELETE FROM otp WHERE id=?").run(id);
        fail("Batas percobaan habis. Daftar atau masuk kembali.");
      }
      db.prepare("UPDATE otp SET tries=? WHERE id=?").run(tries, id);
      fail("Kode salah. Sisa percobaan " + tries + ".");
    }
    db.prepare("DELETE FROM otp WHERE id=?").run(id);
    return item.profile;
  },
};
};
