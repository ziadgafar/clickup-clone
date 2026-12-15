// The same browser login the Supabase CLI uses (supabase/cli: ensure-login.ts, login-crypto.layer.ts).
// ponytail: this endpoint is not in Supabase's public API docs. If it changes, pasting a token still works.
import { createDecipheriv, createECDH, randomUUID } from "node:crypto";
import { API, call, Fail } from "./supabase.js";
export function startLogin() {
  const pair = createECDH("prime256v1"), id = randomUUID(), publicKey = pair.generateKeys("hex", "uncompressed");
  const q = new URLSearchParams({ session_id: id, token_name: `PSD_Tasks_${Math.floor(Date.now() / 1000)}`, public_key: publicKey });
  return { url: `https://supabase.com/dashboard/cli/login?${q}`, secret: JSON.stringify({ id, key: pair.getPrivateKey("hex"), until: Date.now() + 30 * 60_000 }) };
}
export async function finishLogin(secret, code) {
  const { id, key, until } = JSON.parse(secret);
  if (Date.now() > until)
    throw new Fail(400, "This login took too long. Close this window and start again");
  let r;
  try {
    r = await fetch(`${API()}/platform/cli/login/${id}?device_code=${encodeURIComponent(code)}`, { redirect: "error", signal: AbortSignal.timeout(15_000) });
  }
  catch {
    throw new Fail(502, "Could not reach Supabase");
  }
  if (!r.ok)
    throw new Fail(r.status >= 500 ? 502 : 400, r.status >= 500 ? "Supabase login is not available right now" : "Supabase did not accept that code. Codes expire after a few minutes, so open the login page again for a new one");
  let token;
  try {
    const s = await r.json(), pair = createECDH("prime256v1"), sealed = Buffer.from(s.access_token, "hex");
    pair.setPrivateKey(key, "hex");
    const d = createDecipheriv("aes-256-gcm", pair.computeSecret(Buffer.from(s.public_key, "hex")), Buffer.from(s.nonce, "hex"), { authTagLength: 16 }).setAuthTag(sealed.subarray(-16));
    token = Buffer.concat([d.update(sealed.subarray(0, -16)), d.final()]).toString("utf8");
  }
  catch {
    throw new Fail(502, "Could not read the login from Supabase. Paste a token instead");
  }
  const email = (await call(token, "/profile")).primary_email;
  if (typeof email !== "string" || !email)
    throw new Fail(502, "Supabase did not say which email this login belongs to. Paste a token instead");
  return { token, email };
}
