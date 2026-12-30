import { Buffer } from "node:buffer";

// Implicit TLS, no plaintext fallback. Only server-generated email text is sent.
export async function sendGmail(connect, { gmail, pass }, email, text, reset=false) {
  const address = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
  if (![gmail, email].every(v => address.test(v) && !/[\r\n]/.test(v)))
    throw Object.assign(Error(), { code: "EENVELOPE" });
  let socket, timer, stage = "connect";
  async function run() {
    socket = connect({ hostname: "smtp.gmail.com", port: 465 }, { secureTransport: "on" });
    await socket.opened;
    const reader = socket.readable.getReader(), writer = socket.writable.getWriter();
    const decoder = new TextDecoder();
    let buf = "";
    async function expect(step, status, command) {
      stage = step;
      if (command) await writer.write(Buffer.from(command + "\r\n"));
      for (let i = 0; i < 64; i++) {
        while (!buf.includes("\r\n")) {
          const part = await reader.read();
          if (part.done) throw Error();
          buf += decoder.decode(part.value, { stream: true });
          if (buf.length > 16384) throw Error();
        }
        const end = buf.indexOf("\r\n"), line = buf.slice(0, end);
        buf = buf.slice(end + 2);
        const code = Number(line.slice(0, 3));
        if (code !== status) throw Object.assign(Error(), { statusCode: code });
        if (line[3] !== "-") return;
      }
      throw Error();
    }
    await expect("greeting", 220);
    await expect("hello", 250, "EHLO pasarkita.myskill.workers.dev");
    const auth = Buffer.from("\0" + gmail + "\0" + pass).toString("base64");
    await expect("auth", 235, "AUTH PLAIN " + auth);
    await expect("sender", 250, "MAIL FROM:<" + gmail + ">");
    await expect("recipient", 250, "RCPT TO:<" + email + ">");
    await expect("data", 354, "DATA");
    await expect("accept", 250, [
      "From: PasarKita <" + gmail + ">", "To: <" + email + ">",
      "Date: " + new Date().toUTCString(), reset?"Subject: Atur ulang kata sandi PasarKita":"Subject: Aktivasi akun PasarKita",
      "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "",
      text.replace(/\r?\n/g, "\r\n").replace(/^\./gm, ".."), "."
    ].join("\r\n"));
  }
  try {
    await Promise.race([run(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error()), 20000);
    })]);
  } catch (e) {
    const status = e.statusCode || 0;
    console.warn("Gmail SMTP", stage, status);
    const code = stage === "auth" && status >= 500 ? "EAUTH" :
      stage === "recipient" && status >= 500 ? "EENVELOPE" : "ESOCKET";
    throw Object.assign(Error("SMTP " + stage), { code });
  } finally {
    clearTimeout(timer);
    socket?.close().catch(() => {});
  }
}
