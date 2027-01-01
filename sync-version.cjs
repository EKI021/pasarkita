const fs = require("node:fs");
const { version } = require("./package.json");
const file = "public/index.html";
const html = fs.readFileSync(file, "utf8");
const footer = /(<footer>PasarKita v)[\w.+-]+/;
if (!footer.test(html)) throw new Error("Nomor versi di footer tidak ditemukan.");
const updated = html
  .replace(footer, (_, prefix) => prefix + version)
  .replace(/\?v=[\w.+-]+(?=")/g, "?v=" + version);
if (updated !== html) fs.writeFileSync(file, updated);
fs.writeFileSync("public/version.json", JSON.stringify({version})+"\n");
