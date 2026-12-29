const test = require("node:test");
const assert = require("node:assert/strict");
const config = require("./src/auth-config");
const otp = require("./src/otp");
const { DatabaseSync } = require("node:sqlite");

test("Gmail SMTP memakai binding Worker dan OTP sekali pakai", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const profile = { email: "buyer@example.test" };
  const missing = config({ RESEND_API_KEY: "unused" });
  assert.equal(missing.providers.email, false);
  await assert.rejects(otp(db, missing).send(profile), /belum dikonfigurasi/);
  const mail = config({ GMAIL_USER: "sender@example.test", GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop" });
  const {sendGmail} = await import("./src/gmail.mjs");
  let code;
  function connect(target, options) {
    assert.equal(target.hostname, "smtp.gmail.com");
    assert.equal(target.port, 465);
    assert.equal(options.secureTransport, "on");
    let stream;
    const reply = msg => stream.enqueue(Buffer.from(msg + "\r\n"));
    return {
      readable: new ReadableStream({start(c) { stream=c; reply("220 ready"); }}),
      writable: new WritableStream({write(chunk) {
        const line = Buffer.from(chunk).toString();
        if (line.startsWith("EHLO")) {
          stream.enqueue(Buffer.from("250-gm"));
          reply("ail\r\n250 AUTH PLAIN");
        } else if (line.startsWith("AUTH")) reply("235 OK");
        else if (line.startsWith("MAIL")) reply("250 OK");
        else if (line.startsWith("RCPT")) {
          assert.ok(line.includes(profile.email));
          reply("250 OK");
        } else if (line.startsWith("DATA")) reply("354 send");
        else {
          assert.ok(line.endsWith("\r\n.\r\n"));
          code = line.match(/adalah (\d{6})/)[1];
          reply("250 accepted");
        }
      }}),
      async close(){stream.close()}
    };
  }
  const service = otp(db, mail, sendGmail.bind(null,connect));
  const { challenge } = await service.send(profile);
  assert.deepEqual(service.verify(challenge, code), profile);
  assert.throws(() => service.verify(challenge, code));
  await assert.rejects(sendGmail(connect,mail,"a@example.test\r\nBCC: b@example.test",""),{code:"EENVELOPE"});
});
