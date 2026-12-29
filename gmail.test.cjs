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
  let code;
  t.mock.method(require("nodemailer"), "createTransport", options => {
    assert.equal(options.host, "smtp.gmail.com");
    assert.equal(options.port, 465);
    assert.equal(options.secure, true);
    assert.equal(options.auth.pass, "abcdefghijklmnop");
    return { async sendMail(message) {
      assert.equal(message.to.address, profile.email);
      code = message.text.match(/\d{6}/)[0];
      return { accepted: [profile.email] };
    }};
  });
  const service = otp(db, mail);
  const { challenge } = await service.send(profile);
  assert.deepEqual(service.verify(challenge, code), profile);
  assert.throws(() => service.verify(challenge, code));
});
