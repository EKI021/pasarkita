// Read runtime bindings from the Market Durable Object.
module.exports = (env) => {
  const gmail = String(env.GMAIL_USER || "").trim();
  const pass = String(env.GMAIL_APP_PASSWORD || "").replace(/\s/g, "");
  const smtp = /^[^@\s]+@[^@\s]+$/.test(gmail) && pass.length === 16;
  return {
    smtp, gmail, pass,
    providers: { googleId: env.GOOGLE_CLIENT_ID || "", email: smtp, sandbox: false, practice: false },
  };
};
