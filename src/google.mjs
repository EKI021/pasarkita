// Verifikasi ID token Google dengan WebCrypto
const decode = (s) => JSON.parse(Buffer.from(s, "base64url"));
export async function verifyGoogle(token, audience) {
  const [h, p, sig] = token.split(".");
  const header = decode(h), claims = decode(p);
  const { keys } = await (await fetch("https://www.googleapis.com/oauth2/v3/certs")).json();
  const jwk = keys.find((k) => k.kid === header.kid);
  if (header.alg !== "RS256" || !jwk) throw Error("kunci");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, Buffer.from(sig, "base64url"), Buffer.from(h + "." + p));
  const t = Date.now() / 1000;
  if (!ok || claims.aud !== audience || !["accounts.google.com", "https://accounts.google.com"].includes(claims.iss) || !(claims.exp > t))
    throw Error("token");
  return claims;
}
