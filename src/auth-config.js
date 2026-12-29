const fs = require("node:fs"),
  { parseEnv } = require("node:util");
module.exports = function config() {
  let local = {};
  if (process.env.NODE_ENV !== "test" && fs.existsSync(".env.local"))
    local = parseEnv(fs.readFileSync(".env.local", "utf8"));
  const get = (k) => local[k] || process.env[k] || "";
  const googleId = get("GOOGLE_CLIENT_ID");
  const gmail = get("GMAIL_USER"),
    pass = get("GMAIL_APP_PASSWORD").replace(/\s/g, "");
  const key = get("RESEND_API_KEY"),
    from = get("EMAIL_FROM");
  const smtp = !!(gmail && pass),
    resend = !!(key && from);
  return {
    smtp,
    resend,
    key,
    from,
    gmail,
    pass,
    providers: {
      googleId,
      email: smtp || resend,
      sandbox: !smtp && resend && /@resend\.dev>?$/i.test(from.trim()),
      practice:
        process.env.NODE_ENV === "test" &&
        process.env.DB === ":memory:" &&
        process.env.PRACTICE === "yes",
    },
  };
};
